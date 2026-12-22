package store

import (
	"context"
	"fmt"
	"strings"
	"time"
)

const maxFinishChangeReason = 500

type FinishChange struct {
	ID        int64     `json:"id"`
	CaseID    int64     `json:"caseId"`
	FromOn    string    `json:"fromOn"`
	ToOn      string    `json:"toOn"`
	Reason    string    `json:"reason"`
	ChangedAt time.Time `json:"changedAt"`
}

func (s *Store) recordFinishChange(ctx context.Context, tx *Tx, caseID int64, toOn, reason string) error {
	var fromOn string
	if err := tx.QueryRowContext(ctx, `SELECT finish_on FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&fromOn); err != nil {
		return notFoundIfNoRows(err)
	}
	if fromOn == "" || fromOn == toOn {
		return nil
	}
	reason = strings.TrimSpace(reason)
	if reason == "" {
		return fmt.Errorf("%w: finish change reason is required", ErrInvalid)
	}
	if len([]rune(reason)) > maxFinishChangeReason {
		return fmt.Errorf("%w: finish change reason is too long", ErrInvalid)
	}
	_, err := tx.ExecContext(ctx,
		`INSERT INTO case_finish_changes (case_id, from_on, to_on, reason, changed_at) VALUES (?, ?, ?, ?, ?)`,
		caseID, fromOn, toOn, reason, s.timestamp())
	if err != nil {
		return fmt.Errorf("record finish change: %w", err)
	}
	return nil
}

func (s *Store) ListFinishChanges(ctx context.Context, caseID int64) ([]FinishChange, error) {
	changes, err := s.listFinishChanges(ctx, oneCase(caseID))
	return changes.of(caseID), err
}

func (s *Store) listFinishChanges(ctx context.Context, scope caseScope) (byCase[FinishChange], error) {
	where, args := scope.filter("case_id")
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, case_id, from_on, to_on, reason, changed_at FROM case_finish_changes WHERE `+where+` ORDER BY changed_at, id`, args...)
	if err != nil {
		return nil, fmt.Errorf("list finish changes: %w", err)
	}
	defer func() { _ = rows.Close() }()
	changes := byCase[FinishChange]{}
	for rows.Next() {
		var change FinishChange
		var changedAt string
		if err := rows.Scan(&change.ID, &change.CaseID, &change.FromOn, &change.ToOn, &change.Reason, &changedAt); err != nil {
			return nil, fmt.Errorf("scan finish change: %w", err)
		}
		change.ChangedAt = mustParseTime(changedAt)
		changes.add(change.CaseID, change)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate finish changes: %w", err)
	}
	return changes, nil
}

const maxChangeOrderExtraDays = 365

func (s *Store) extendFinishForChangeOrder(ctx context.Context, tx *Tx, caseID, orderID int64) error {
	var number int64
	var title, finishOn string
	var extraDays int
	err := tx.QueryRowContext(ctx,
		`SELECT o.number, o.title, o.extra_days, c.finish_on FROM change_orders o JOIN cases c ON c.id = o.case_id WHERE o.id = ?`, orderID).
		Scan(&number, &title, &extraDays, &finishOn)
	if err != nil {
		return notFoundIfNoRows(err)
	}
	if extraDays == 0 || finishOn == "" {
		return nil
	}
	calendar, err := s.caseCalendar(ctx, tx, caseID)
	if err != nil {
		return err
	}
	toOn, err := calendar.AddWorkingDays(finishOn, extraDays)
	if err != nil {
		return fmt.Errorf("parse finish date: %w", err)
	}
	reason := fmt.Sprintf("變更單 #%d %s：業主同意工期增加 %d 天", number, truncateRunes(title, 100), extraDays)
	if err := s.recordFinishChange(ctx, tx, caseID, toOn, reason); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE cases SET finish_on = ? WHERE id = ?`, toOn, caseID); err != nil {
		return fmt.Errorf("extend finish date: %w", err)
	}
	return nil
}

func truncateRunes(text string, limit int) string {
	runes := []rune(text)
	if len(runes) <= limit {
		return text
	}
	return string(runes[:limit]) + "…"
}
