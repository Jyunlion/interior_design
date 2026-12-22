package store

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
)

func (list clientList[I, L]) change(ctx context.Context, s *Store, caseID int64, change func(tx *Tx, before clientListState[I, L], now string) error) error {
	return s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		before, err := list.load(ctx, tx, caseID)
		if err != nil {
			return err
		}
		now := s.timestamp()
		if err := change(tx, before, now); err != nil {
			return err
		}
		after, err := list.load(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if err := list.saveAwaiting(ctx, tx, caseID, before.awaiting(), after.awaiting(), now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
}

func (list clientList[I, L]) saveAwaiting(ctx context.Context, tx *Tx, caseID int64, before, after bool, now string) error {
	if before == after {
		return nil
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO `+list.states+` (case_id, awaiting, changed_at) VALUES (?, ?, ?)
		 ON CONFLICT (case_id) DO UPDATE SET awaiting = excluded.awaiting, changed_at = excluded.changed_at, reminded_at = NULL, remind_count = 0`,
		caseID, after, now); err != nil {
		return fmt.Errorf("save list state: %w", err)
	}
	if !after {
		return nil
	}
	if _, err := tx.ExecContext(ctx, `UPDATE share_links SET sent_at = NULL WHERE kind = ? AND target_id = ? AND revoked_at IS NULL`, list.share, caseID); err != nil {
		return fmt.Errorf("mark list link unsent: %w", err)
	}
	return nil
}

func (list clientList[I, L]) changeItem(ctx context.Context, s *Store, id int64, change func(tx *Tx, before clientListState[I, L]) error) (int64, error) {
	var caseID int64
	if err := s.db.QueryRowContext(ctx, `SELECT case_id FROM `+list.items+` WHERE id = ?`, id).Scan(&caseID); err != nil {
		return 0, notFoundIfNoRows(err)
	}
	return caseID, list.change(ctx, s, caseID, func(tx *Tx, before clientListState[I, L], _ string) error {
		if before.index(id) < 0 {
			return ErrNotFound
		}
		return change(tx, before)
	})
}

func (list clientList[I, L]) deleteItem(ctx context.Context, s *Store, id int64) (int64, error) {
	return list.changeItem(ctx, s, id, func(tx *Tx, _ clientListState[I, L]) error {
		if _, err := tx.ExecContext(ctx, `DELETE FROM `+list.items+` WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete list item: %w", err)
		}
		return nil
	})
}

func (list clientList[I, L]) markReviewed(ctx context.Context, s *Store, caseID int64) error {
	if _, err := s.db.ExecContext(ctx, `UPDATE `+list.items+` SET needs_review = FALSE WHERE case_id = ? AND needs_review`, caseID); err != nil {
		return fmt.Errorf("mark list reviewed: %w", err)
	}
	return nil
}

func (list clientList[I, L]) shareWithClient(ctx context.Context, s *Store, caseID int64) error {
	return list.change(ctx, s, caseID, func(tx *Tx, before clientListState[I, L], now string) error {
		if len(before.items) == 0 {
			return fmt.Errorf("%w: add at least one list item", ErrInvalid)
		}
		_, err := ensureShareLink(ctx, tx, caseID, list.share, caseID, now)
		return err
	})
}

func (list clientList[I, L]) recordReminder(ctx context.Context, s *Store, caseID int64) error {
	result, err := s.db.ExecContext(ctx, `UPDATE `+list.states+` SET reminded_at = ?, remind_count = remind_count + 1 WHERE case_id = ? AND awaiting
		AND EXISTS (SELECT 1 FROM share_links WHERE kind = ? AND target_id = ? AND revoked_at IS NULL)`, s.timestamp(), caseID, list.share, caseID)
	if err != nil {
		return fmt.Errorf("record list reminder: %w", err)
	}
	if updated, err := result.RowsAffected(); err != nil || updated == 0 {
		return fmt.Errorf("%w: the list is not waiting for confirmation", ErrWrongState)
	}
	return nil
}

type listReply struct {
	seen  string
	notes []ListNoteInput
	added int
}

func (list clientList[I, L]) confirm(ctx context.Context, s *Store, caseID int64, by Requester, reply listReply, add func(tx *Tx, before []I, now string) (int, error)) error {
	name, err := signerName(by.Name)
	if err != nil {
		return err
	}
	if reply.seen == "" {
		return fmt.Errorf("%w: the list page is out of date", ErrWrongState)
	}
	if reply.added > maxListAdditions || len(reply.notes) > maxListItems {
		return fmt.Errorf("%w: too many list items", ErrInvalid)
	}
	return list.change(ctx, s, caseID, func(tx *Tx, before clientListState[I, L], now string) error {
		if len(before.items) == 0 || reply.seen != before.fingerprint() {
			return fmt.Errorf("%w: the list changed since the client opened it", ErrWrongState)
		}
		changed, err := list.saveNotes(ctx, tx, before, reply.notes)
		if err != nil {
			return err
		}
		added, err := add(tx, before.items, now)
		if err != nil {
			return err
		}
		if !before.awaiting() && changed+added == 0 {
			return fmt.Errorf("%w: this list is already confirmed", ErrWrongState)
		}
		return list.saveConfirmation(ctx, tx, caseID, before.confirmed, by, name, now)
	})
}

func (list clientList[I, L]) saveConfirmation(ctx context.Context, tx *Tx, caseID int64, previous *ListConfirmation[L], by Requester, name, now string) error {
	version := 1
	if previous != nil {
		version = previous.Version + 1
	}
	if version > maxListConfirmations {
		return fmt.Errorf("%w: this list was confirmed too many times", ErrWrongState)
	}
	confirmed, err := list.load(ctx, tx, caseID)
	if err != nil {
		return err
	}
	lines, err := json.Marshal(confirmed.lines())
	if err != nil {
		return fmt.Errorf("encode list confirmation: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO `+list.confirmations+` (case_id, version, lines, confirmed_at, confirmed_by, confirmed_ip, confirmed_user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		caseID, version, string(lines), now, name, by.IP, by.UserAgent); err != nil {
		return fmt.Errorf("insert list confirmation: %w", err)
	}
	return nil
}

func (list clientList[I, L]) saveNotes(ctx context.Context, tx *Tx, before clientListState[I, L], notes []ListNoteInput) (int, error) {
	changed := 0
	for _, input := range notes {
		note := strings.TrimSpace(input.Note)
		if tooLong(note, maxListNoteRunes) {
			return 0, fmt.Errorf("%w: list note is too long", ErrInvalid)
		}
		index := before.index(input.ID)
		if index < 0 {
			return 0, fmt.Errorf("%w: the list changed since the client opened it", ErrWrongState)
		}
		if before.items[index].noteFromClient() == note {
			continue
		}
		if _, err := tx.ExecContext(ctx, `UPDATE `+list.items+` SET client_note = ?, needs_review = TRUE WHERE id = ?`, note, input.ID); err != nil {
			return 0, fmt.Errorf("save list note: %w", err)
		}
		changed++
	}
	return changed, nil
}
