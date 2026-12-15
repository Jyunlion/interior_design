package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

func (s *Store) RecordQuoteReminder(ctx context.Context, id int64) (Quote, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		_, status, err := quoteState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != QuoteSent {
			return fmt.Errorf("%w: only a sent quote can be reminded", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE quotes SET last_reminded_at = ?, remind_count = remind_count + 1 WHERE id = ?`, s.timestamp(), id); err != nil {
			return fmt.Errorf("record quote reminder: %w", err)
		}
		return nil
	})
	if err != nil {
		return Quote{}, err
	}
	return s.loadQuote(ctx, id)
}

func (s *Store) RecordClientIntakeReminder(ctx context.Context, id int64) (ClientIntake, error) {
	intake, err := s.GetClientIntake(ctx, id)
	if err != nil {
		return ClientIntake{}, err
	}
	if intake.Status != IntakeWaiting {
		return ClientIntake{}, fmt.Errorf("%w: only an unfilled intake can be reminded", ErrWrongState)
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE client_intakes SET last_reminded_at = ?, remind_count = remind_count + 1 WHERE id = ?`, s.timestamp(), id); err != nil {
		return ClientIntake{}, fmt.Errorf("record intake reminder: %w", err)
	}
	return s.GetClientIntake(ctx, id)
}

func (s *Store) RecordChangeOrderReminder(ctx context.Context, id int64) (ChangeOrder, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		_, status, err := changeOrderState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != ChangeOrderSent {
			return fmt.Errorf("%w: only a sent change order can be reminded", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE change_orders SET last_reminded_at = ?, remind_count = remind_count + 1 WHERE id = ?`, s.timestamp(), id); err != nil {
			return fmt.Errorf("record change order reminder: %w", err)
		}
		return nil
	})
	if err != nil {
		return ChangeOrder{}, err
	}
	return s.loadChangeOrder(ctx, id)
}

func (order ChangeOrder) ForClient() ChangeOrder {
	order.Items = WithoutCosts(order.Items)
	order.LastRemindedAt = nil
	order.RemindCount = 0
	return order
}

func (s *Store) RecordMeetingReminder(ctx context.Context, id int64) (MeetingNote, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		_, status, err := meetingState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != MeetingSent {
			return fmt.Errorf("%w: only a sent meeting note can be reminded", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE meeting_notes SET last_reminded_at = ?, remind_count = remind_count + 1 WHERE id = ?`, s.timestamp(), id); err != nil {
			return fmt.Errorf("record meeting reminder: %w", err)
		}
		return nil
	})
	if err != nil {
		return MeetingNote{}, err
	}
	return s.GetMeeting(ctx, id)
}

func (note MeetingNote) ForClient() MeetingNote {
	note.LastRemindedAt = nil
	note.RemindCount = 0
	return note
}

type SelectionsReminder struct {
	LastRemindedAt *time.Time `json:"lastRemindedAt"`
	RemindCount    int        `json:"remindCount"`
}

type SelectionsShare struct {
	Token    string
	SharedAt *time.Time
	SelectionsReminder
}

func (s *Store) SelectionsShare(ctx context.Context, caseID int64) (SelectionsShare, error) {
	var share SelectionsShare
	var token, sharedAt, remindedAt sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT l.token, l.created_at, c.selections_reminded_at, c.selections_remind_count FROM cases c
		 LEFT JOIN LATERAL (SELECT token, created_at FROM share_links WHERE kind = ? AND target_id = c.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) l ON true
		 WHERE c.id = ?`, ShareSelections, caseID).Scan(&token, &sharedAt, &remindedAt, &share.RemindCount)
	if err != nil {
		return SelectionsShare{}, notFoundIfNoRows(err)
	}
	share.Token = token.String
	share.SharedAt = parseTime(sharedAt)
	share.LastRemindedAt = parseTime(remindedAt)
	return share, nil
}

func (s *Store) RecordSelectionsReminder(ctx context.Context, caseID int64) (SelectionsReminder, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		var id int64
		if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&id); err != nil {
			return notFoundIfNoRows(err)
		}
		var drafts int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM material_selections WHERE case_id = ? AND status = ?`, caseID, SelectionDraft).Scan(&drafts); err != nil {
			return fmt.Errorf("count draft selections: %w", err)
		}
		if drafts == 0 || activeShareToken(ctx, tx, ShareSelections, caseID) == "" {
			return fmt.Errorf("%w: no selections are waiting for confirmation", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE cases SET selections_reminded_at = ?, selections_remind_count = selections_remind_count + 1 WHERE id = ?`, s.timestamp(), caseID); err != nil {
			return fmt.Errorf("record selections reminder: %w", err)
		}
		return nil
	})
	if err != nil {
		return SelectionsReminder{}, err
	}
	share, err := s.SelectionsShare(ctx, caseID)
	return share.SelectionsReminder, err
}

func clearSelectionsReminder(ctx context.Context, tx *Tx, caseID int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE cases SET selections_reminded_at = NULL, selections_remind_count = 0 WHERE id = ?`, caseID); err != nil {
		return fmt.Errorf("clear selections reminder: %w", err)
	}
	return nil
}

func clearSelectionsReminderWithoutDrafts(ctx context.Context, tx *Tx, caseID int64) error {
	var waiting bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM material_selections WHERE case_id = ? AND status = ?)`, caseID, SelectionDraft).Scan(&waiting); err != nil {
		return fmt.Errorf("check draft selections: %w", err)
	}
	if waiting {
		return nil
	}
	return clearSelectionsReminder(ctx, tx, caseID)
}
