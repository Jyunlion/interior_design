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
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, case_id, from_on, to_on, reason, changed_at FROM case_finish_changes WHERE case_id = ? ORDER BY changed_at, id`, caseID)
	if err != nil {
		return nil, fmt.Errorf("list finish changes: %w", err)
	}
	defer func() { _ = rows.Close() }()
	changes := []FinishChange{}
	for rows.Next() {
		var change FinishChange
		var changedAt string
		if err := rows.Scan(&change.ID, &change.CaseID, &change.FromOn, &change.ToOn, &change.Reason, &changedAt); err != nil {
			return nil, fmt.Errorf("scan finish change: %w", err)
		}
		change.ChangedAt = mustParseTime(changedAt)
		changes = append(changes, change)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate finish changes: %w", err)
	}
	return changes, nil
}
