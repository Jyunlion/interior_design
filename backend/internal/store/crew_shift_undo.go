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
	ChangeOrderIDs []int64           `json:"changeOrderIds,omitempty"`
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

const (
	groupShifts = "crew_shifts"
	singleMoves = "crew_moves"
)

func (undo *crewShiftUndo) save(ctx context.Context, tx *Tx, table string, caseID int64, key, now string) error {
	content, err := json.Marshal(undo)
	if err != nil {
		return fmt.Errorf("encode crew shift undo: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO `+table+` (case_id, key, before, created_at) VALUES (?, ?, ?, ?)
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
		content, err := takeShiftUndo(ctx, tx, caseID, input.Key)
		if err != nil {
			return err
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
		if err := reopenChangeOrderShifts(ctx, tx, caseID, undo.ChangeOrderIDs); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
}

func takeShiftUndo(ctx context.Context, tx *Tx, caseID int64, key string) (string, error) {
	for _, table := range []string{singleMoves, groupShifts} {
		var content string
		err := tx.QueryRowContext(ctx, `DELETE FROM `+table+` WHERE case_id = ? AND key = ? RETURNING before`, caseID, key).Scan(&content)
		if err == nil {
			return content, nil
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return "", fmt.Errorf("take crew shift undo: %w", err)
		}
	}
	return "", errShiftedVisitsChanged
}

func (s *Store) rememberCrewMove(ctx context.Context, tx *Tx, id int64, input CrewAssignmentInput) (func() (string, error), error) {
	undo := crewShiftUndo{}
	if err := undo.remember(ctx, tx, CrewShiftVisit{ID: id, To: CrewDates{StartsOn: input.StartsOn, EndsOn: input.EndsOn}}); err != nil {
		return nil, notFoundIfNoRows(err)
	}
	move := undo.Visits[0]
	var caseID int64
	var shown, crewName string
	if err := tx.QueryRowContext(ctx, `SELECT a.case_id, a.crew_name, CAST(`+crewEntryDayOf("a")+` AS TEXT) FROM crew_assignments a WHERE a.id = ?`, id).Scan(&caseID, &crewName, scanEntryDay(&shown)); err != nil {
		return nil, fmt.Errorf("read crew before move: %w", err)
	}
	sameDates := move.From.EndsOn == move.To.EndsOn && (move.From.StartsOn == move.To.StartsOn || shown == move.To.StartsOn)
	if sameDates || crewName != input.CrewName {
		return func() (string, error) { return "", nil }, nil
	}
	return func() (string, error) {
		now := s.timestamp()
		key := textFingerprint(fmt.Sprint(id, move.From, move.To, now))
		return key, undo.save(ctx, tx, singleMoves, caseID, key, now)
	}, nil
}

func (before crewBeforeShift) restore(ctx context.Context, tx *Tx, now string) error {
	var told bool
	err := tx.QueryRowContext(ctx,
		`SELECT heard.at IS NOT NULL OR a.confirmed_at IS NOT NULL FROM crew_assignments a `+crewLastHeard+`
		 WHERE a.id = ? AND a.starts_on = ? AND a.ends_on = ? AND a.done_at IS NULL AND a.called_off_at IS NULL AND a.reschedule_requested_at IS NULL`,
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
	return before.putBack(ctx, tx)
}

func (before crewBeforeShift) putBack(ctx context.Context, tx *Tx) error {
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
