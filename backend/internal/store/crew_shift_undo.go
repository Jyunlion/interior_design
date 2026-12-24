package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
)

type crewShiftUndo struct {
	Visits         []crewBeforeShift `json:"visits"`
	FinishFrom     string            `json:"finishFrom"`
	FinishTo       string            `json:"finishTo"`
	FinishChangeID int64             `json:"finishChangeId"`
}

type crewBeforeShift struct {
	ID             int64     `json:"id"`
	To             CrewDates `json:"to"`
	From           CrewDates `json:"from"`
	Known          CrewDates `json:"known"`
	KnownConfirmed bool      `json:"knownConfirmed"`
	ChangedAt      *string   `json:"changedAt"`
	SeenAt         *string   `json:"seenAt"`
	ConfirmedAt    *string   `json:"confirmedAt"`
	ConfirmedBy    string    `json:"confirmedBy"`
	AskedAt        *string   `json:"askedAt"`
}

var errShiftedVisitsChanged = fmt.Errorf("%w: the schedule changed since the shift", ErrWrongState)

func (undo *crewShiftUndo) remember(ctx context.Context, tx *Tx, visit CrewShiftVisit) error {
	before := crewBeforeShift{ID: visit.ID, To: visit.To}
	err := tx.QueryRowContext(ctx,
		`SELECT starts_on, ends_on, known_starts_on, known_ends_on, known_confirmed, dates_changed_at, dates_seen_at, confirmed_at, confirmed_by, reschedule_requested_at
		 FROM crew_assignments WHERE id = ?`, visit.ID).
		Scan(&before.From.StartsOn, &before.From.EndsOn, &before.Known.StartsOn, &before.Known.EndsOn, &before.KnownConfirmed,
			&before.ChangedAt, &before.SeenAt, &before.ConfirmedAt, &before.ConfirmedBy, &before.AskedAt)
	if err != nil {
		return fmt.Errorf("remember crew dates: %w", err)
	}
	undo.Visits = append(undo.Visits, before)
	return nil
}

func (undo *crewShiftUndo) save(ctx context.Context, tx *Tx, caseID int64, key, now string) error {
	content, err := json.Marshal(undo)
	if err != nil {
		return fmt.Errorf("encode crew shift undo: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO crew_shifts (case_id, key, before, created_at) VALUES (?, ?, ?, ?)
		 ON CONFLICT (case_id) DO UPDATE SET key = EXCLUDED.key, before = EXCLUDED.before, created_at = EXCLUDED.created_at`, caseID, key, string(content), now); err != nil {
		return fmt.Errorf("save crew shift undo: %w", err)
	}
	return nil
}

func (s *Store) UndoCrewShift(ctx context.Context, caseID int64, input CrewShiftUndoInput) error {
	return s.inTx(ctx, func(tx *Tx) error {
		if err := lockCaseVisits(ctx, tx, `SELECT id FROM cases WHERE id = ?`, caseID); err != nil {
			return err
		}
		var content string
		err := tx.QueryRowContext(ctx, `DELETE FROM crew_shifts WHERE case_id = ? AND key = ? RETURNING before`, caseID, input.Key).Scan(&content)
		if errors.Is(err, sql.ErrNoRows) {
			return errShiftedVisitsChanged
		}
		if err != nil {
			return fmt.Errorf("take crew shift undo: %w", err)
		}
		var undo crewShiftUndo
		if err := json.Unmarshal([]byte(content), &undo); err != nil {
			return fmt.Errorf("decode crew shift undo: %w", err)
		}
		now := s.timestamp()
		for _, visit := range undo.Visits {
			if err := visit.restore(ctx, tx, now); err != nil {
				return err
			}
		}
		if err := undo.restoreFinish(ctx, tx, caseID); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
}

func (before crewBeforeShift) restore(ctx context.Context, tx *Tx, now string) error {
	var told bool
	err := tx.QueryRowContext(ctx,
		`SELECT dates_seen_at IS NOT NULL OR confirmed_at IS NOT NULL FROM crew_assignments
		 WHERE id = ? AND starts_on = ? AND ends_on = ? AND done_at IS NULL AND reschedule_requested_at IS NULL`,
		before.ID, before.To.StartsOn, before.To.EndsOn).Scan(&told)
	if errors.Is(err, sql.ErrNoRows) {
		return errShiftedVisitsChanged
	}
	if err != nil {
		return fmt.Errorf("check shifted visit: %w", err)
	}
	if told {
		return setCrewDates(ctx, tx, before.ID, before.From, now)
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE crew_assignments SET starts_on = ?, ends_on = ?, known_starts_on = ?, known_ends_on = ?, known_confirmed = ?, dates_changed_at = ?, dates_seen_at = ?,
		 confirmed_at = ?, confirmed_by = ?, reschedule_requested_at = ? WHERE id = ?`,
		before.From.StartsOn, before.From.EndsOn, before.Known.StartsOn, before.Known.EndsOn, before.KnownConfirmed, before.ChangedAt, before.SeenAt,
		before.ConfirmedAt, before.ConfirmedBy, before.AskedAt, before.ID); err != nil {
		return fmt.Errorf("restore crew dates: %w", err)
	}
	return nil
}

func (undo crewShiftUndo) restoreFinish(ctx context.Context, tx *Tx, caseID int64) error {
	if undo.FinishChangeID == 0 {
		return nil
	}
	result, err := tx.ExecContext(ctx, `UPDATE cases SET finish_on = ? WHERE id = ? AND finish_on = ?`, undo.FinishFrom, caseID, undo.FinishTo)
	if err != nil {
		return fmt.Errorf("restore finish date: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return errShiftedVisitsChanged
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM case_finish_changes WHERE id = ? AND case_id = ?`, undo.FinishChangeID, caseID); err != nil {
		return fmt.Errorf("remove finish change: %w", err)
	}
	return nil
}
