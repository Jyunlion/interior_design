package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type AcceptanceShare struct {
	Token    string
	SharedAt *time.Time
	WorkLeft *domain.WorkLeft
	DoneAt   *time.Time

	OpenDefectReports int
	DefectsAnsweredAt *time.Time
	SelectionsReminder
}

func (s *Store) AcceptanceShare(ctx context.Context, caseID int64) (AcceptanceShare, error) {
	var share AcceptanceShare
	var token, sharedAt, remindedAt sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT l.token, l.sent_at, c.acceptance_reminded_at, c.acceptance_remind_count FROM cases c
		 LEFT JOIN LATERAL (SELECT token, sent_at FROM share_links WHERE kind = ? AND target_id = c.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) l ON true
		 WHERE c.id = ?`, ShareAcceptance, caseID).Scan(&token, &sharedAt, &remindedAt, &share.RemindCount)
	if err != nil {
		return AcceptanceShare{}, notFoundIfNoRows(err)
	}
	share.Token = token.String
	share.SharedAt = parseTime(sharedAt)
	share.LastRemindedAt = parseTime(remindedAt)
	return share, nil
}

func (s *Store) RecordAcceptanceReminder(ctx context.Context, caseID int64) (SelectionsReminder, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		var accepted bool
		if err := tx.QueryRowContext(ctx, `SELECT accepted_at IS NOT NULL FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&accepted); err != nil {
			return notFoundIfNoRows(err)
		}
		var open int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM punch_items WHERE case_id = ? AND status = ?`, caseID, PunchOpen).Scan(&open); err != nil {
			return fmt.Errorf("count open punch items: %w", err)
		}
		if accepted || open > 0 || activeShareToken(ctx, tx, ShareAcceptance, caseID) == "" {
			return fmt.Errorf("%w: acceptance is not waiting for the client", ErrWrongState)
		}
		if err := ensureDefectReportsAnswered(ctx, tx, caseID); err != nil {
			return err
		}
		if err := s.ensureWorkFinished(ctx, tx, caseID); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE cases SET acceptance_reminded_at = ?, acceptance_remind_count = acceptance_remind_count + 1 WHERE id = ?`, s.timestamp(), caseID); err != nil {
			return fmt.Errorf("record acceptance reminder: %w", err)
		}
		return nil
	})
	if err != nil {
		return SelectionsReminder{}, err
	}
	share, err := s.AcceptanceShare(ctx, caseID)
	return share.SelectionsReminder, err
}

func clearAcceptanceReminder(ctx context.Context, tx *Tx, caseID int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE cases SET acceptance_reminded_at = NULL, acceptance_remind_count = 0 WHERE id = ?`, caseID); err != nil {
		return fmt.Errorf("clear acceptance reminder: %w", err)
	}
	return nil
}

func (s *Store) RecordSettlementReminder(ctx context.Context, id int64) (SettlementRecord, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		var snapshot string
		var confirmed, superseded bool
		err := tx.QueryRowContext(ctx,
			`SELECT case_id, snapshot, confirmed_at IS NOT NULL,
			   EXISTS (SELECT 1 FROM settlements newer WHERE newer.case_id = settlements.case_id AND newer.version > settlements.version)
			 FROM settlements WHERE id = ? FOR UPDATE`, id).Scan(&caseID, &snapshot, &confirmed, &superseded)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if confirmed || superseded || activeShareToken(ctx, tx, ShareSettlement, id) == "" {
			return fmt.Errorf("%w: only a sent settlement can be reminded", ErrWrongState)
		}
		current, _, err := computeSettlement(ctx, tx, caseID)
		if err != nil {
			return err
		}
		same, err := sameSettlement(snapshot, current)
		if err != nil {
			return err
		}
		if !same {
			return fmt.Errorf("%w: settlement has changed since it was sent", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE settlements SET last_reminded_at = ?, remind_count = remind_count + 1 WHERE id = ?`, s.timestamp(), id); err != nil {
			return fmt.Errorf("record settlement reminder: %w", err)
		}
		return nil
	})
	if err != nil {
		return SettlementRecord{}, err
	}
	return s.GetSettlement(ctx, id)
}

func (record SettlementRecord) ForClient() SettlementRecord {
	record.LastRemindedAt = nil
	record.RemindCount = 0
	refunds := make([]ClientRefund, len(record.Refunds))
	for i, refund := range record.Refunds {
		refunds[i] = refund.ForClient()
	}
	record.Refunds = refunds
	return record
}
