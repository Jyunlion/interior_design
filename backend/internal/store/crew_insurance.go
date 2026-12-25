package store

import (
	"context"
	"database/sql"
	"fmt"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	maxCrewInsuranceNoteRunes = 100
	minCrewInsuranceYear      = 2000
	maxCrewInsuranceYear      = 2099
	CrewInsuranceByDesigner   = "designer"
	CrewInsuranceByCrew       = "crew"
	CrewInsuranceDueDays      = 14
)

type CrewInsuranceInput struct {
	ExpiresOn string `json:"expiresOn"`
	Note      string `json:"note"`
}

type CrewInsurance struct {
	CrewInsuranceInput
	UpdatedAt *time.Time `json:"updatedAt"`
	UpdatedBy string     `json:"updatedBy"`
}

type CrewAssignmentInsurance struct {
	ContactID int64  `json:"contactId"`
	ExpiresOn string `json:"expiresOn"`
	Note      string `json:"note"`
	Phone     string `json:"phone"`
}

func (input CrewInsuranceInput) normalized() (CrewInsuranceInput, error) {
	input.ExpiresOn = strings.TrimSpace(input.ExpiresOn)
	input.Note = strings.TrimSpace(input.Note)
	if utf8.RuneCountInString(input.Note) > maxCrewInsuranceNoteRunes {
		return input, fmt.Errorf("%w: insurance note is too long", ErrInvalid)
	}
	if input.ExpiresOn == "" {
		return input, nil
	}
	day, err := time.Parse(time.DateOnly, input.ExpiresOn)
	if err != nil || day.Year() < minCrewInsuranceYear || day.Year() > maxCrewInsuranceYear {
		return input, fmt.Errorf("%w: insurance expiry must be a YYYY-MM-DD date", ErrInvalid)
	}
	return input, nil
}

func scanCrewInsurance(expiresOn, note string, updatedAt sql.NullString, updatedBy string) CrewInsurance {
	return CrewInsurance{CrewInsuranceInput: CrewInsuranceInput{ExpiresOn: expiresOn, Note: note}, UpdatedAt: parseTime(updatedAt), UpdatedBy: updatedBy}
}

func (s *Store) SetCrewInsurance(ctx context.Context, contactID int64, input CrewInsuranceInput) (CrewContact, error) {
	input, err := input.normalized()
	if err != nil {
		return CrewContact{}, err
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE crew_contacts SET insurance_expires_on = ?, insurance_note = ?, insurance_updated_at = ?, insurance_updated_by = ? WHERE id = ?`,
		input.ExpiresOn, input.Note, s.timestamp(), CrewInsuranceByDesigner, contactID)
	if err != nil {
		return CrewContact{}, fmt.Errorf("set crew insurance: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return CrewContact{}, ErrNotFound
	}
	return s.getCrewContact(ctx, contactID)
}

func (s *Store) SetCrewInsuranceByScheduleToken(ctx context.Context, token string, input CrewInsuranceInput) error {
	if token == "" {
		return ErrNotFound
	}
	input, err := input.normalized()
	if err != nil {
		return err
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE crew_contacts SET insurance_expires_on = ?, insurance_note = ?, insurance_updated_at = ?, insurance_updated_by = ? WHERE schedule_token = ?`,
		input.ExpiresOn, input.Note, s.timestamp(), CrewInsuranceByCrew, token)
	if err != nil {
		return fmt.Errorf("set crew insurance from schedule link: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) CrewInsuranceByAssignment(ctx context.Context, assignmentIDs []int64) (map[int64]CrewAssignmentInsurance, error) {
	if len(assignmentIDs) == 0 {
		return map[int64]CrewAssignmentInsurance{}, nil
	}
	return s.crewInsuranceWhere(ctx, `a.id = ANY(?)`, assignmentIDs)
}

func (s *Store) CrewInsuranceOfCase(ctx context.Context, caseID int64) (map[int64]CrewAssignmentInsurance, error) {
	return s.crewInsuranceWhere(ctx, `a.case_id = ?`, caseID)
}

func (s *Store) crewInsuranceWhere(ctx context.Context, where string, args ...any) (map[int64]CrewAssignmentInsurance, error) {
	found := map[int64]CrewAssignmentInsurance{}
	err := eachRow(ctx, s.db, "crew insurance by assignment",
		`SELECT DISTINCT ON (a.id) a.id, k.id, k.insurance_expires_on, k.insurance_note, k.phone
		 FROM crew_assignments a JOIN crew_contacts k ON `+crewContactMatch+`
		 WHERE `+where+`
		 ORDER BY a.id, k.insurance_expires_on DESC, k.id`, args,
		func(row rowScanner) error {
			var assignmentID int64
			var insurance CrewAssignmentInsurance
			if err := row.Scan(&assignmentID, &insurance.ContactID, &insurance.ExpiresOn, &insurance.Note, &insurance.Phone); err != nil {
				return err
			}
			found[assignmentID] = insurance
			return nil
		})
	return found, err
}

const crewInsuranceDueColumn = `
	(SELECT string_agg(CAST(k.id AS TEXT), ',' ORDER BY k.id) FROM crew_contacts k WHERE k.insurance_expires_on <> '' AND k.insurance_expires_on <= ?
		AND EXISTS (SELECT 1 FROM ` + siteVisits + ` a WHERE a.case_id = cases.id AND a.done_at IS NULL
			AND a.starts_on <= ? AND a.ends_on >= ? AND ` + crewContactMatch + `))`

func crewInsuranceDueBy(now time.Time) string {
	return taipeiDayStart(now, CrewInsuranceDueDays).Format(time.DateOnly)
}

func parseContactIDs(joined sql.NullString) []int64 {
	if !joined.Valid || joined.String == "" {
		return nil
	}
	parts := strings.Split(joined.String, ",")
	ids := make([]int64, 0, len(parts))
	for _, part := range parts {
		id, err := strconv.ParseInt(part, 10, 64)
		if err == nil {
			ids = append(ids, id)
		}
	}
	return ids
}
