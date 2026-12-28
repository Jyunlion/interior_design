package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	MaxCrewReworkPhotos   = 3
	maxCrewReworkNoteRune = 300
)

const crewDoneToConfirmColumn = `
	CASE WHEN accepted_at IS NOT NULL OR archived_at IS NOT NULL THEN 0 ELSE
		(SELECT COUNT(*) FROM crew_assignments ka WHERE ka.case_id = cases.id AND ka.done_at IS NOT NULL AND ka.done_confirmed_at IS NULL
			AND (ka.rework_requested_at IS NULL OR ka.rework_done_at IS NOT NULL)
			AND NOT EXISTS (SELECT 1 FROM crew_issues i WHERE i.fix_assignment_id = ka.id AND ` + crewFixOpen + `)) END`

const crewOpenPunchTradesColumn = `
	COALESCE((SELECT CAST(json_agg(p.trade) AS TEXT) FROM punch_items p
		WHERE p.case_id = a.case_id AND p.status = 'open' AND p.fix_reported_at IS NULL), '[]')`

func countSameTrade(trade, rawTrades string) (int, error) {
	var trades []string
	if err := json.Unmarshal([]byte(rawTrades), &trades); err != nil {
		return 0, fmt.Errorf("decode open punch trades: %w", err)
	}
	count := 0
	for _, punchTrade := range trades {
		if domain.SameTrade(punchTrade, trade) {
			count++
		}
	}
	return count, nil
}

type CrewDoneReview struct {
	DoneConfirmedAt *time.Time  `json:"doneConfirmedAt"`
	Rework          *CrewRework `json:"rework"`
}

type CrewRework struct {
	RequestedAt time.Time  `json:"requestedAt"`
	Note        string     `json:"note"`
	PhotoIDs    []int64    `json:"photoIds"`
	DoneAt      *time.Time `json:"doneAt"`
	DoneBy      string     `json:"doneBy"`
	DoneNote    string     `json:"doneNote"`
}

type crewReworkScan struct {
	requestedAt sql.NullString
	note        string
	doneAt      sql.NullString
	doneBy      string
	doneNote    string
}

func (a *CrewAssignment) setRework(photoIDs []int64) {
	requestedAt := parseTime(a.rework.requestedAt)
	if requestedAt == nil {
		a.Rework = nil
		return
	}
	a.Rework = &CrewRework{
		RequestedAt: *requestedAt, Note: a.rework.note, PhotoIDs: nonNilIDs(photoIDs),
		DoneAt: parseTime(a.rework.doneAt), DoneBy: a.rework.doneBy, DoneNote: a.rework.doneNote,
	}
}

func (a CrewAssignment) ReworkOpen() bool {
	return a.DoneConfirmedAt == nil && a.Rework != nil && a.Rework.DoneAt == nil
}

type CrewDoneConfirmInput struct {
	Confirmed bool `json:"confirmed"`
}

func (s *Store) SetCrewDoneConfirmed(ctx context.Context, id int64, input CrewDoneConfirmInput) (CrewAssignment, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		now := s.timestamp()
		fixes := settledFixes(id, input.Confirmed, now)
		err := tx.QueryRowContext(ctx, `WITH fixes AS (`+fixes.query+`) UPDATE crew_assignments SET done_confirmed_at = CASE WHEN ? THEN COALESCE(done_confirmed_at, ?) END, done_by = CASE WHEN done_at IS NULL THEN '設計師' ELSE done_by END, done_at = COALESCE(done_at, ?)
			WHERE id = ? AND (done_at IS NOT NULL OR (? AND rework_requested_at IS NOT NULL)) RETURNING case_id`, append(fixes.args, input.Confirmed, now, now, id, input.Confirmed)...).Scan(&caseID)
		if errors.Is(err, sql.ErrNoRows) {
			return crewNotDone(ctx, tx, id)
		}
		if err != nil {
			return fmt.Errorf("set crew done confirmed: %w", err)
		}
		if input.Confirmed {
			if err := rememberDoneContent(ctx, tx, id, doneAsPlanned); err != nil {
				return err
			}
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return CrewAssignment{}, err
	}
	return answer(s, CrewAssignment{ID: id}, func() (CrewAssignment, error) { return s.GetCrewAssignment(ctx, id) })
}

func crewNotDone(ctx context.Context, tx *Tx, id int64) error {
	if err := tx.QueryRowContext(ctx, `SELECT id FROM crew_assignments WHERE id = ?`, id).Scan(&id); err != nil {
		return notFoundIfNoRows(err)
	}
	return fmt.Errorf("%w: crew has not reported done", ErrWrongState)
}

type CrewReworkInput struct {
	Note     string  `json:"note"`
	PhotoIDs []int64 `json:"photoIds"`
}

func (input CrewReworkInput) normalized() (CrewReworkInput, error) {
	input.Note = strings.TrimSpace(input.Note)
	switch {
	case input.Note == "":
		return input, fmt.Errorf("%w: rework note is required", ErrInvalid)
	case utf8.RuneCountInString(input.Note) > maxCrewReworkNoteRune:
		return input, fmt.Errorf("%w: rework note is too long", ErrInvalid)
	case len(input.PhotoIDs) > MaxCrewReworkPhotos:
		return input, fmt.Errorf("%w: too many rework photos", ErrInvalid)
	}
	return input, nil
}

func (s *Store) RequestCrewRework(ctx context.Context, id int64, input CrewReworkInput) (CrewAssignment, error) {
	input, err := input.normalized()
	if err != nil {
		return CrewAssignment{}, err
	}
	current, err := s.GetCrewAssignment(ctx, id)
	if err != nil {
		return CrewAssignment{}, err
	}
	switch {
	case current.DoneAt == nil:
		return CrewAssignment{}, fmt.Errorf("%w: crew has not reported done", ErrWrongState)
	case current.DoneConfirmedAt != nil:
		return CrewAssignment{}, fmt.Errorf("%w: done is already confirmed", ErrWrongState)
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		if err := saveRework(ctx, tx, current.CaseID, id, input, false, now); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_issues SET fix_reported_at = NULL WHERE fix_assignment_id = ? AND fix_done_at IS NULL`, id); err != nil {
			return fmt.Errorf("wait for crew fixes again: %w", err)
		}
		return touchCase(ctx, tx, current.CaseID, now)
	})
	if err != nil {
		return CrewAssignment{}, err
	}
	return s.GetCrewAssignment(ctx, id)
}

type CrewReworkDoneInput struct {
	Name     string  `json:"name"`
	Note     string  `json:"note"`
	PhotoIDs []int64 `json:"photoIds"`
}

func (s *Store) ReportCrewReworkDone(ctx context.Context, id int64, input CrewReworkDoneInput) (CrewAssignment, error) {
	name, err := signerName(input.Name)
	if err != nil {
		return CrewAssignment{}, err
	}
	note := strings.TrimSpace(input.Note)
	switch {
	case utf8.RuneCountInString(note) > maxCrewNoteRune:
		return CrewAssignment{}, fmt.Errorf("%w: note is too long", ErrInvalid)
	case len(input.PhotoIDs) > MaxCrewPhotos:
		return CrewAssignment{}, fmt.Errorf("%w: too many crew photos", ErrInvalid)
	}
	current, err := s.GetCrewAssignment(ctx, id)
	if err != nil {
		return CrewAssignment{}, err
	}
	if !current.ReworkOpen() {
		return CrewAssignment{}, fmt.Errorf("%w: no rework is waiting", ErrWrongState)
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		since, err := reworkPhotosSince(ctx, tx, id, current.Rework.RequestedAt)
		if err != nil {
			return err
		}
		if err := keepLeftoverPhotos(ctx, tx, id, since, input.PhotoIDs); err != nil {
			return err
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`UPDATE crew_assignments SET rework_done_at = ?, rework_done_by = ?, rework_done_note = ?, done_by = CASE WHEN done_at IS NULL THEN ? ELSE done_by END, done_at = COALESCE(done_at, ?) WHERE id = ?`,
			now, name, note, name, now, id); err != nil {
			return fmt.Errorf("report crew rework done: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_issues SET fix_reported_at = COALESCE(fix_reported_at, ?) WHERE fix_assignment_id = ? AND fix_asked_at IS NOT NULL AND fix_done_at IS NULL`, now, id); err != nil {
			return fmt.Errorf("report crew fixes: %w", err)
		}
		if err := rememberDoneContent(ctx, tx, id, doneAsShownToCrew); err != nil {
			return err
		}
		return touchCase(ctx, tx, current.CaseID, now)
	})
	if err != nil {
		return CrewAssignment{}, err
	}
	return s.GetCrewAssignment(ctx, id)
}

func reworkPhotosSince(ctx context.Context, tx *Tx, id int64, requestedAt time.Time) (string, error) {
	since := formatTime(requestedAt)
	var lastLeftover sql.NullString
	if err := tx.QueryRowContext(ctx, `SELECT MAX(reported_at) FROM crew_leftover_reports WHERE crew_assignment_id = ?`, id).Scan(&lastLeftover); err != nil {
		return "", fmt.Errorf("last leftover report: %w", err)
	}
	if lastLeftover.Valid && lastLeftover.String > since {
		since = lastLeftover.String
	}
	return since, nil
}
