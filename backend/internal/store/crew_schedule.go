package store

import (
	"context"
	"database/sql"
	"fmt"
	"sort"
	"strings"
	"time"
)

type CrewAssignmentInput struct {
	Trade     string `json:"trade"`
	CrewName  string `json:"crewName"`
	CrewPhone string `json:"crewPhone"`
	StartsOn  string `json:"startsOn"`
	EndsOn    string `json:"endsOn"`
	Note      string `json:"note"`
}

type CrewAssignment struct {
	ID          int64      `json:"id"`
	CaseID      int64      `json:"caseId"`
	CaseName    string     `json:"caseName"`
	CaseAddress string     `json:"caseAddress"`
	ConfirmedAt *time.Time `json:"confirmedAt"`
	ConfirmedBy string     `json:"confirmedBy"`
	CrewAssignmentInput
}

const crewAssignmentColumns = `a.id, a.case_id, c.name, c.address, a.trade, a.crew_name, a.crew_phone, a.starts_on, a.ends_on, a.note, a.confirmed_at, a.confirmed_by`

const maxScheduleRangeDays = 62

func (input CrewAssignmentInput) normalized() (CrewAssignmentInput, error) {
	input.Trade = strings.TrimSpace(input.Trade)
	input.CrewName = strings.TrimSpace(input.CrewName)
	input.CrewPhone = strings.TrimSpace(input.CrewPhone)
	input.Note = strings.TrimSpace(input.Note)
	if input.Trade == "" {
		return input, fmt.Errorf("%w: trade is required", ErrInvalid)
	}
	starts, err := time.Parse(time.DateOnly, input.StartsOn)
	if err != nil {
		return input, fmt.Errorf("%w: start date must be YYYY-MM-DD", ErrInvalid)
	}
	if input.EndsOn == "" {
		input.EndsOn = input.StartsOn
	}
	ends, err := time.Parse(time.DateOnly, input.EndsOn)
	if err != nil || ends.Before(starts) {
		return input, fmt.Errorf("%w: end date must not be before start date", ErrInvalid)
	}
	return input, nil
}

func scanCrewAssignment(row interface{ Scan(...any) error }) (CrewAssignment, error) {
	var a CrewAssignment
	var confirmedAt sql.NullString
	err := row.Scan(&a.ID, &a.CaseID, &a.CaseName, &a.CaseAddress, &a.Trade, &a.CrewName, &a.CrewPhone, &a.StartsOn, &a.EndsOn, &a.Note,
		&confirmedAt, &a.ConfirmedBy)
	a.ConfirmedAt = parseTime(confirmedAt)
	return a, err
}

func (s *Store) queryCrewAssignments(ctx context.Context, where string, args ...any) ([]CrewAssignment, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+crewAssignmentColumns+` FROM crew_assignments a JOIN cases c ON c.id = a.case_id WHERE `+where+
			` ORDER BY a.starts_on, a.ends_on, a.id`, args...)
	if err != nil {
		return nil, fmt.Errorf("list crew assignments: %w", err)
	}
	defer func() { _ = rows.Close() }()
	assignments := []CrewAssignment{}
	for rows.Next() {
		a, err := scanCrewAssignment(rows)
		if err != nil {
			return nil, fmt.Errorf("scan crew assignment: %w", err)
		}
		assignments = append(assignments, a)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate crew assignments: %w", err)
	}
	return assignments, nil
}

func (s *Store) ListCaseSchedule(ctx context.Context, caseID int64) ([]CrewAssignment, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	return s.queryCrewAssignments(ctx, `a.case_id = ?`, caseID)
}

func (s *Store) ListScheduleBetween(ctx context.Context, from, to string) ([]CrewAssignment, error) {
	fromDay, errFrom := time.Parse(time.DateOnly, from)
	toDay, errTo := time.Parse(time.DateOnly, to)
	if errFrom != nil || errTo != nil || toDay.Before(fromDay) || toDay.Sub(fromDay) > maxScheduleRangeDays*24*time.Hour {
		return nil, fmt.Errorf("%w: schedule range must be YYYY-MM-DD and at most 62 days", ErrInvalid)
	}
	return s.queryCrewAssignments(ctx, `c.archived_at IS NULL AND a.starts_on <= ? AND a.ends_on >= ?`, to, from)
}

func (s *Store) GetCrewAssignment(ctx context.Context, id int64) (CrewAssignment, error) {
	row := s.db.QueryRowContext(ctx,
		`SELECT `+crewAssignmentColumns+` FROM crew_assignments a JOIN cases c ON c.id = a.case_id WHERE a.id = ?`, id)
	a, err := scanCrewAssignment(row)
	if err != nil {
		return CrewAssignment{}, notFoundIfNoRows(err)
	}
	return a, nil
}

func (s *Store) CreateCrewAssignment(ctx context.Context, caseID int64, input CrewAssignmentInput) (CrewAssignment, error) {
	input, err := input.normalized()
	if err != nil {
		return CrewAssignment{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		now := s.timestamp()
		err := tx.QueryRowContext(ctx,
			`INSERT INTO crew_assignments (case_id, trade, crew_name, crew_phone, starts_on, ends_on, note, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			caseID, input.Trade, input.CrewName, input.CrewPhone, input.StartsOn, input.EndsOn, input.Note, now).Scan(&id)
		if err != nil {
			return fmt.Errorf("insert crew assignment: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return CrewAssignment{}, err
	}
	return s.GetCrewAssignment(ctx, id)
}

func (s *Store) UpdateCrewAssignment(ctx context.Context, id int64, input CrewAssignmentInput) (CrewAssignment, error) {
	input, err := input.normalized()
	if err != nil {
		return CrewAssignment{}, err
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE crew_assignments SET trade = ?, crew_name = ?, crew_phone = ?, starts_on = ?, ends_on = ?, note = ?,
		 confirmed_at = CASE WHEN starts_on = ? AND ends_on = ? THEN confirmed_at END,
		 confirmed_by = CASE WHEN starts_on = ? AND ends_on = ? THEN confirmed_by ELSE '' END
		 WHERE id = ?`,
		input.Trade, input.CrewName, input.CrewPhone, input.StartsOn, input.EndsOn, input.Note,
		input.StartsOn, input.EndsOn, input.StartsOn, input.EndsOn, id)
	if err != nil {
		return CrewAssignment{}, fmt.Errorf("update crew assignment: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return CrewAssignment{}, ErrNotFound
	}
	return s.GetCrewAssignment(ctx, id)
}

func (s *Store) DeleteCrewAssignment(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		result, err := tx.ExecContext(ctx, `DELETE FROM crew_assignments WHERE id = ?`, id)
		if err != nil {
			return fmt.Errorf("delete crew assignment: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return ErrNotFound
		}
		return revokeShareLinks(ctx, tx, ShareCrew, id, s.timestamp())
	})
}

func (s *Store) ConfirmCrewAssignment(ctx context.Context, id int64, by Requester) (CrewAssignment, error) {
	name := strings.TrimSpace(by.Name)
	if name == "" {
		return CrewAssignment{}, fmt.Errorf("%w: name is required", ErrInvalid)
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE crew_assignments SET confirmed_at = ?, confirmed_by = ? WHERE id = ?`, s.timestamp(), truncateRunes(name, 40), id)
	if err != nil {
		return CrewAssignment{}, fmt.Errorf("confirm crew assignment: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return CrewAssignment{}, ErrNotFound
	}
	return s.GetCrewAssignment(ctx, id)
}

type Crew struct {
	Name     string `json:"name"`
	Trade    string `json:"trade"`
	Phone    string `json:"phone"`
	LastSeen string `json:"lastSeen"`
}

func (s *Store) ListCrews(ctx context.Context) ([]Crew, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT DISTINCT ON (crew_name, trade) crew_name, trade, crew_phone, starts_on
		 FROM crew_assignments
		 WHERE crew_name <> ''
		 ORDER BY crew_name, trade, starts_on DESC, id DESC`)
	if err != nil {
		return nil, fmt.Errorf("list crews: %w", err)
	}
	defer func() { _ = rows.Close() }()
	crews := []Crew{}
	for rows.Next() {
		var crew Crew
		if err := rows.Scan(&crew.Name, &crew.Trade, &crew.Phone, &crew.LastSeen); err != nil {
			return nil, fmt.Errorf("scan crew: %w", err)
		}
		crews = append(crews, crew)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate crews: %w", err)
	}
	sort.SliceStable(crews, func(i, j int) bool { return crews[i].LastSeen > crews[j].LastSeen })
	return crews, nil
}
