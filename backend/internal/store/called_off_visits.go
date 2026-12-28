package store

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"time"
)

const maxVisitsCalledOff = 100

type LeftoverVisit struct {
	ID          int64      `json:"id"`
	CaseName    string     `json:"caseName"`
	Trade       string     `json:"trade"`
	CrewName    string     `json:"crewName"`
	CrewPhone   string     `json:"crewPhone"`
	Told        *CrewDates `json:"told"`
	CalledOffAt *time.Time `json:"calledOffAt"`
	ToldOffAt   *time.Time `json:"toldOffAt"`
	SeenOffAt   *time.Time `json:"seenOffAt"`
	ShareToken  string     `json:"shareToken"`
	ClaimedPay  int64      `json:"claimedPay"`
	WorkerDays  int64      `json:"workerDays"`
	CrewDates
}

type LeftoverVisits struct {
	Coming    []LeftoverVisit `json:"coming"`
	CalledOff []LeftoverVisit `json:"calledOff"`
}

type VisitsCalledOffInput struct {
	VisitIDs []int64 `json:"visitIds"`
}

var errVisitCannotBeCalledOff = fmt.Errorf("%w: a visit was finished, removed or called off", ErrWrongState)

func (s *Store) LeftoverVisits(ctx context.Context, caseID int64) (LeftoverVisits, error) {
	found := LeftoverVisits{Coming: []LeftoverVisit{}, CalledOff: []LeftoverVisit{}}
	if err := s.caseExists(caseID)(ctx); err != nil {
		return found, err
	}
	today := s.today()
	err := eachRow(ctx, s.db, "leftover visits",
		`SELECT a.id, c.name, a.trade, a.crew_name, a.crew_phone, CAST(`+crewEntryDayOf("a")+` AS TEXT), a.ends_on,
		   COALESCE(heard.starts_on, a.known_starts_on), COALESCE(heard.ends_on, a.known_ends_on),
		   a.called_off_at, a.called_off_told_at, CASE WHEN a.called_off_at IS NOT NULL THEN a.dates_seen_at END,
		   COALESCE((SELECT l.token FROM share_links l WHERE l.kind = ? AND l.target_id = a.id AND l.revoked_at IS NULL ORDER BY l.created_at DESC LIMIT 1), ''),
		   (SELECT COALESCE(SUM(k.amount), 0) FROM crew_claims k WHERE k.crew_assignment_id = a.id AND k.status NOT IN ('returned', 'withdrawn')),
		   (SELECT COALESCE(SUM(d.workers), 0) FROM crew_labor_days d WHERE d.crew_assignment_id = a.id)
		 FROM crew_assignments a JOIN cases c ON c.id = a.case_id `+crewLastHeard+`
		 WHERE a.case_id = ? AND a.done_at IS NULL AND (a.called_off_at IS NOT NULL OR a.ends_on > ?)`, []any{ShareCrew, caseID, today},
		func(row rowScanner) error {
			var visit LeftoverVisit
			var told CrewDates
			var calledOffAt, toldOffAt, seenOffAt sql.NullString
			if err := row.Scan(&visit.ID, &visit.CaseName, &visit.Trade, &visit.CrewName, &visit.CrewPhone, scanEntryDay(&visit.StartsOn), &visit.EndsOn,
				&told.StartsOn, &told.EndsOn, &calledOffAt, &toldOffAt, &seenOffAt, &visit.ShareToken, &visit.ClaimedPay, &visit.WorkerDays); err != nil {
				return err
			}
			if told.StartsOn != "" {
				visit.Told = &told
			}
			visit.CalledOffAt, visit.ToldOffAt, visit.SeenOffAt = parseTime(calledOffAt), parseTime(toldOffAt), parseTime(seenOffAt)
			switch {
			case visit.CalledOffAt != nil:
				found.CalledOff = append(found.CalledOff, visit)
			case visit.StartsOn > today:
				found.Coming = append(found.Coming, visit)
			}
			return nil
		})
	for _, visits := range [][]LeftoverVisit{found.Coming, found.CalledOff} {
		slices.SortFunc(visits, func(a, b LeftoverVisit) int {
			return cmp.Or(cmp.Compare(a.StartsOn, b.StartsOn), cmp.Compare(a.EndsOn, b.EndsOn), cmp.Compare(a.ID, b.ID))
		})
	}
	return found, err
}

func (s *Store) CallOffVisits(ctx context.Context, caseID int64, input VisitsCalledOffInput) error {
	return s.changeLeftoverVisits(ctx, caseID, input, `called_off_at IS NULL AND done_at IS NULL`, func(tx *Tx, id int64, now string) error {
		return callOffVisit(ctx, tx, id, now)
	})
}

func callOffVisit(ctx context.Context, tx *Tx, id int64, now string) error {
	undo := crewShiftUndo{}
	var dates CrewDates
	if err := tx.QueryRowContext(ctx, `SELECT starts_on, ends_on FROM crew_assignments WHERE id = ?`, id).Scan(&dates.StartsOn, &dates.EndsOn); err != nil {
		return fmt.Errorf("read visit to call off: %w", err)
	}
	if err := undo.remember(ctx, tx, CrewShiftVisit{ID: id, To: dates}); err != nil {
		return err
	}
	before, err := json.Marshal(undo.Visits[0])
	if err != nil {
		return fmt.Errorf("encode visit before calling off: %w", err)
	}
	if err := keepHeardDates(ctx, tx, id, now); err != nil {
		return err
	}
	if err := reopenIssuesFixedBy(ctx, tx, id); err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx,
		`UPDATE crew_assignments SET called_off_at = ?, called_off_told_at = NULL, called_off_before = ?, confirmed_at = NULL, confirmed_by = '', reschedule_requested_at = NULL WHERE id = ?`,
		now, string(before), id)
	return err
}

func (s *Store) UndoCallOffVisits(ctx context.Context, caseID int64, input VisitsCalledOffInput) error {
	return s.changeLeftoverVisits(ctx, caseID, input, `called_off_at IS NOT NULL`, func(tx *Tx, id int64, now string) error {
		var heard bool
		var raw string
		if err := tx.QueryRowContext(ctx, `SELECT called_off_told_at IS NOT NULL OR dates_seen_at IS NOT NULL, called_off_before FROM crew_assignments WHERE id = ?`, id).Scan(&heard, &raw); err != nil {
			return fmt.Errorf("read visit called off: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE crew_assignments SET called_off_at = NULL, called_off_told_at = NULL, called_off_before = '' WHERE id = ?`, id); err != nil {
			return fmt.Errorf("bring back visit: %w", err)
		}
		if heard {
			return forgetToldDates(ctx, tx, id)
		}
		var before crewBeforeShift
		if err := json.Unmarshal([]byte(raw), &before); err != nil {
			return fmt.Errorf("decode visit before calling off: %w", err)
		}
		return before.putBack(ctx, tx)
	})
}

func (s *Store) RecordVisitsToldOff(ctx context.Context, caseID int64, input VisitsCalledOffInput) error {
	return s.changeLeftoverVisits(ctx, caseID, input, `called_off_at IS NOT NULL`, func(tx *Tx, id int64, now string) error {
		_, err := tx.ExecContext(ctx, `UPDATE crew_assignments SET called_off_told_at = ? WHERE id = ?`, now, id)
		return err
	})
}

func (s *Store) changeLeftoverVisits(ctx context.Context, caseID int64, input VisitsCalledOffInput, condition string, change func(tx *Tx, id int64, now string) error) error {
	ids := slices.Compact(slices.Sorted(slices.Values(input.VisitIDs)))
	if len(ids) == 0 || len(ids) > maxVisitsCalledOff {
		return fmt.Errorf("%w: which visits is required", ErrInvalid)
	}
	return s.inTx(ctx, func(tx *Tx) error {
		found := 0
		err := eachRow(ctx, tx, "lock leftover visits", `SELECT id FROM crew_assignments WHERE case_id = ? AND id = ANY(?) AND `+condition+` ORDER BY id FOR UPDATE`, []any{caseID, ids},
			func(row rowScanner) error {
				found++
				return row.Scan(new(int64))
			})
		if err != nil {
			return err
		}
		if found != len(ids) {
			return errVisitCannotBeCalledOff
		}
		now := s.timestamp()
		for _, id := range ids {
			if err := change(tx, id, now); err != nil {
				return fmt.Errorf("change leftover visit: %w", err)
			}
		}
		return touchCase(ctx, tx, caseID, now)
	})
}

func forgetToldDates(ctx context.Context, tx *Tx, id int64) error {
	for _, query := range []string{
		`UPDATE crew_assignments SET known_starts_on = '', known_ends_on = '', known_confirmed = FALSE, dates_changed_at = NULL, dates_seen_at = NULL WHERE id = ?`,
		`DELETE FROM crew_date_sends WHERE crew_assignment_id = ?`,
	} {
		if _, err := tx.ExecContext(ctx, query, id); err != nil {
			return fmt.Errorf("forget told dates: %w", err)
		}
	}
	return nil
}
