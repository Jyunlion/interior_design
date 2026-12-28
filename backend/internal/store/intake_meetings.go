package store

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"strings"
)

const (
	intakeMeetingTitle  = "見面"
	carriedMeetingTitle = "初次見面"
)

type IntakeMeetingInput struct {
	MeetingOn string `json:"meetingOn"`
	MeetingAt string `json:"meetingAt"`
}

func (input IntakeMeetingInput) normalized() (IntakeMeetingInput, error) {
	input.MeetingOn = strings.TrimSpace(input.MeetingOn)
	input.MeetingAt = strings.TrimSpace(input.MeetingAt)
	if input == (IntakeMeetingInput{}) {
		return input, nil
	}
	return input, checkAppointmentTime(input.MeetingOn, input.MeetingAt)
}

func (s *Store) SetIntakeMeeting(ctx context.Context, id int64, input IntakeMeetingInput) (ClientIntake, error) {
	input, err := input.normalized()
	if err != nil {
		return ClientIntake{}, err
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE client_intakes SET meeting_on = ?, meeting_at = ?, meeting_move_told_at = NULL WHERE id = ? AND submitted_at IS NOT NULL AND converted_at IS NULL`, input.MeetingOn, input.MeetingAt, id)
	if err != nil {
		return ClientIntake{}, fmt.Errorf("set intake meeting: %w", err)
	}
	if err := s.leadChanged(ctx, result, `SELECT 1 FROM client_intakes WHERE id = ?`, id); err != nil {
		return ClientIntake{}, err
	}
	return s.GetClientIntake(ctx, id)
}

func carryIntakeMeeting(ctx context.Context, tx *Tx, intakeID, caseID int64, now string) error {
	_, err := tx.ExecContext(ctx,
		`INSERT INTO case_appointments (case_id, starts_on, starts_at, title, place, note, agreed, created_at, move_told_at)
		 SELECT c.id, i.meeting_on, i.meeting_at, ?, CASE WHEN c.address = '' THEN i.address ELSE '' END, '', TRUE, ?, i.meeting_move_told_at
		 FROM client_intakes i JOIN cases c ON c.id = i.case_id WHERE i.id = ? AND c.id = ? AND i.meeting_on <> ''`, carriedMeetingTitle, now, intakeID, caseID)
	if err != nil {
		return fmt.Errorf("carry intake meeting: %w", err)
	}
	return nil
}

func (s *Store) ListVisitsBetween(ctx context.Context, from, to string) ([]Appointment, error) {
	var visits, meetings []Appointment
	err := s.Together(ctx,
		func(ctx context.Context) (err error) {
			visits, err = s.ListAppointmentsBetween(ctx, from, to)
			return err
		},
		func(ctx context.Context) (err error) {
			meetings, err = s.intakeMeetingsBetween(ctx, from, to)
			return err
		})
	if err != nil {
		return nil, err
	}
	visits = append(visits, meetings...)
	slices.SortStableFunc(visits, func(a, b Appointment) int {
		return cmp.Or(cmp.Compare(a.StartsOn, b.StartsOn), cmp.Compare(a.StartsAt, b.StartsAt))
	})
	return visits, nil
}

func (s *Store) intakeMeetingsBetween(ctx context.Context, from, to string) ([]Appointment, error) {
	meetings := []Appointment{}
	err := eachRow(ctx, s.db, "intake meetings",
		`SELECT id, COALESCE(NULLIF(contact_name, ''), label), phone, address, meeting_on, meeting_at, meeting_move_told_at IS NOT NULL, updated_at FROM client_intakes
		 WHERE `+openIntakeLead+` AND meeting_on >= ? AND meeting_on <= ? ORDER BY meeting_on, meeting_at, id`, []any{from, to},
		func(row rowScanner) error {
			visit := Appointment{Title: intakeMeetingTitle, Agreed: true}
			var answeredAt string
			err := row.Scan(&visit.IntakeID, &visit.CaseName, &visit.IntakePhone, &visit.Place, &visit.StartsOn, &visit.StartsAt, &visit.Moving, &answeredAt)
			visit.CaseAddress = visit.Place
			visit.CreatedAt = mustParseTime(answeredAt)
			meetings = append(meetings, visit)
			return err
		})
	return meetings, err
}
