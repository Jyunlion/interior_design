package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	MaxCrewDayRate       = 100_000
	MaxCrewLaborWorkers  = 20
	CrewLaborReportDays  = 7
	maxCrewLaborNoteRune = 100
)

type CrewLaborDay struct {
	WorkOn      string     `json:"workOn"`
	Workers     int        `json:"workers"`
	Note        string     `json:"note"`
	ReportedBy  string     `json:"reportedBy"`
	ReportedAt  time.Time  `json:"reportedAt"`
	CorrectedAt *time.Time `json:"correctedAt"`
	Leave       *SiteLeave `json:"leave,omitempty"`
}

type CrewLaborReportInput struct {
	Name    string `json:"name"`
	WorkOn  string `json:"workOn"`
	Workers int    `json:"workers"`
	Note    string `json:"note"`
}

type CrewLaborDayInput struct {
	Workers int    `json:"workers"`
	Note    string `json:"note"`
}

const crewLaborDayColumns = `d.crew_assignment_id, d.work_on, d.workers, d.note, d.reported_by, d.reported_at, d.corrected_at, COALESCE((SELECT ` + siteLeaveJSON + ` FROM site_leave_checks v WHERE v.crew_assignment_id = d.crew_assignment_id AND v.work_on = d.work_on), '')`

func scanCrewLaborDay(row rowScanner) (int64, CrewLaborDay, error) {
	var assignmentID int64
	var day CrewLaborDay
	var reportedAt, leave string
	var correctedAt sql.NullString
	err := row.Scan(&assignmentID, &day.WorkOn, &day.Workers, &day.Note, &day.ReportedBy, &reportedAt, &correctedAt, &leave)
	if err != nil {
		return 0, day, err
	}
	day.ReportedAt = mustParseTime(reportedAt)
	day.CorrectedAt = parseTime(correctedAt)
	day.Leave, err = decodeSiteLeave(leave)
	return assignmentID, day, err
}

func (s *Store) laborDaysByAssignment(ctx context.Context, scope caseScope) (map[int64][]CrewLaborDay, error) {
	where, args := scope.filter("a.case_id")
	byAssignment := map[int64][]CrewLaborDay{}
	err := eachRow(ctx, s.db, "crew labor days",
		`SELECT `+crewLaborDayColumns+` FROM crew_labor_days d JOIN crew_assignments a ON a.id = d.crew_assignment_id WHERE `+where+` ORDER BY d.work_on DESC`, args,
		func(row rowScanner) error {
			assignmentID, day, err := scanCrewLaborDay(row)
			byAssignment[assignmentID] = append(byAssignment[assignmentID], day)
			return err
		})
	return byAssignment, err
}

func (s *Store) laborDaysFor(ctx context.Context, assignmentID int64) ([]CrewLaborDay, error) {
	days := []CrewLaborDay{}
	err := eachRow(ctx, s.db, "crew labor days",
		`SELECT `+crewLaborDayColumns+` FROM crew_labor_days d WHERE d.crew_assignment_id = ? ORDER BY d.work_on DESC`, []any{assignmentID},
		func(row rowScanner) error {
			_, day, err := scanCrewLaborDay(row)
			days = append(days, day)
			return err
		})
	return days, err
}

func normalizedLaborDay(workers int, note string) (string, error) {
	if workers < 1 || workers > MaxCrewLaborWorkers {
		return "", fmt.Errorf("%w: workers must be between 1 and %d", ErrInvalid, MaxCrewLaborWorkers)
	}
	note = strings.TrimSpace(note)
	if utf8.RuneCountInString(note) > maxCrewLaborNoteRune {
		return "", fmt.Errorf("%w: labor note is too long", ErrInvalid)
	}
	return note, nil
}

func validWorkDate(workOn string) error {
	if _, err := time.Parse(time.DateOnly, workOn); err != nil {
		return fmt.Errorf("%w: work date must be YYYY-MM-DD", ErrInvalid)
	}
	return nil
}

func (s *Store) dayRateAssignment(ctx context.Context, id int64) (CrewAssignment, error) {
	assignment, err := s.GetCrewAssignment(ctx, id)
	if err != nil {
		return CrewAssignment{}, err
	}
	if assignment.DayRate == nil {
		return CrewAssignment{}, fmt.Errorf("%w: schedule is not paid by the day", ErrWrongState)
	}
	return assignment, nil
}

func (s *Store) ReportCrewLaborDay(ctx context.Context, id int64, input CrewLaborReportInput) (CrewAssignment, error) {
	name, err := signerName(input.Name)
	if err != nil {
		return CrewAssignment{}, err
	}
	note, err := normalizedLaborDay(input.Workers, input.Note)
	if err != nil {
		return CrewAssignment{}, err
	}
	if err := validWorkDate(input.WorkOn); err != nil {
		return CrewAssignment{}, err
	}
	today := s.Now().In(domain.Taipei)
	earliest := today.AddDate(0, 0, -CrewLaborReportDays).Format(time.DateOnly)
	if input.WorkOn > today.Format(time.DateOnly) || input.WorkOn < earliest {
		return CrewAssignment{}, fmt.Errorf("%w: work date must be within the last %d days", ErrInvalid, CrewLaborReportDays)
	}
	assignment, err := s.dayRateAssignment(ctx, id)
	if err != nil {
		return CrewAssignment{}, err
	}
	if input.WorkOn < assignment.plannedStartsOn {
		return CrewAssignment{}, fmt.Errorf("%w: work date is before the start date", ErrInvalid)
	}
	now := s.timestamp()
	err = s.inTx(ctx, func(tx *Tx) error {
		result, err := tx.ExecContext(ctx,
			`INSERT INTO crew_labor_days (crew_assignment_id, work_on, workers, note, reported_by, reported_at)
			 VALUES (?, ?, ?, ?, ?, ?)
			 ON CONFLICT (crew_assignment_id, work_on) DO UPDATE SET workers = EXCLUDED.workers, note = EXCLUDED.note,
			   reported_by = EXCLUDED.reported_by, reported_at = EXCLUDED.reported_at
			 WHERE crew_labor_days.reported_by <> '' AND crew_labor_days.corrected_at IS NULL`,
			id, input.WorkOn, input.Workers, note, name, now)
		if err != nil {
			return fmt.Errorf("report crew labor day: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return fmt.Errorf("%w: the designer has set this labor day", ErrWrongState)
		}
		return confirmEntryByLabor(ctx, tx, id, name, now)
	})
	if err != nil {
		return CrewAssignment{}, err
	}
	return s.GetCrewAssignment(ctx, id)
}

func confirmEntryByLabor(ctx context.Context, tx *Tx, id int64, reporter, now string) error {
	_, err := tx.ExecContext(ctx,
		`UPDATE crew_assignments SET confirmed_at = ?, confirmed_by = ?, `+confirmCurrentDates+`
		 WHERE id = ? AND (confirmed_at IS NULL OR confirmed_by = '') AND reschedule_requested_at IS NULL AND done_at IS NULL`,
		now, reporter, now, id)
	if err != nil {
		return fmt.Errorf("confirm entry by labor report: %w", err)
	}
	return nil
}

func (s *Store) SetCrewLaborDay(ctx context.Context, id int64, workOn string, input CrewLaborDayInput) (CrewAssignment, error) {
	note, err := normalizedLaborDay(input.Workers, input.Note)
	if err != nil {
		return CrewAssignment{}, err
	}
	if err := validWorkDate(workOn); err != nil {
		return CrewAssignment{}, err
	}
	if workOn > s.Now().In(domain.Taipei).Format(time.DateOnly) {
		return CrewAssignment{}, fmt.Errorf("%w: work date cannot be in the future", ErrInvalid)
	}
	if _, err := s.dayRateAssignment(ctx, id); err != nil {
		return CrewAssignment{}, err
	}
	now := s.timestamp()
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO crew_labor_days (crew_assignment_id, work_on, workers, note, reported_at)
		 VALUES (?, ?, ?, ?, ?)
		 ON CONFLICT (crew_assignment_id, work_on) DO UPDATE SET workers = EXCLUDED.workers, note = EXCLUDED.note,
		   corrected_at = CASE WHEN crew_labor_days.reported_by = '' THEN NULL ELSE ? END`,
		id, workOn, input.Workers, note, now, now)
	if err != nil {
		return CrewAssignment{}, fmt.Errorf("set crew labor day: %w", err)
	}
	return s.GetCrewAssignment(ctx, id)
}

func (s *Store) DeleteCrewLaborDay(ctx context.Context, id int64, workOn string) (CrewAssignment, error) {
	result, err := s.db.ExecContext(ctx, `DELETE FROM crew_labor_days WHERE crew_assignment_id = ? AND work_on = ?`, id, workOn)
	if err != nil {
		return CrewAssignment{}, fmt.Errorf("delete crew labor day: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return CrewAssignment{}, ErrNotFound
	}
	return s.GetCrewAssignment(ctx, id)
}
