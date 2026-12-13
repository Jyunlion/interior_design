package store

import (
	"context"
	"fmt"
	"time"
)

type CrewReminder struct {
	CrewAssignment
	ShareToken string `json:"shareToken"`
}

type AppointmentReminder struct {
	Appointment
	ClientName    string `json:"clientName"`
	Address       string `json:"caseAddress"`
	ProgressToken string `json:"progressToken"`
}

type DayReminders struct {
	Crews        []CrewReminder        `json:"crews"`
	Appointments []AppointmentReminder `json:"appointments"`
}

func (s *Store) DayReminders(ctx context.Context, day string) (DayReminders, error) {
	if _, err := time.Parse(time.DateOnly, day); err != nil {
		return DayReminders{}, fmt.Errorf("%w: day must be YYYY-MM-DD", ErrInvalid)
	}
	assignments, err := s.queryCrewAssignments(ctx, `c.archived_at IS NULL AND a.starts_on = ? AND a.done_at IS NULL`, day)
	if err != nil {
		return DayReminders{}, err
	}
	appointments, err := s.ListAppointmentsBetween(ctx, day, day)
	if err != nil {
		return DayReminders{}, err
	}
	assignmentIDs := make([]int64, 0, len(assignments))
	for _, a := range assignments {
		assignmentIDs = append(assignmentIDs, a.ID)
	}
	caseIDs := make([]int64, 0, len(appointments))
	for _, appointment := range appointments {
		caseIDs = append(caseIDs, appointment.CaseID)
	}
	crewTokens, err := s.activeShareTokensFor(ctx, ShareCrew, assignmentIDs)
	if err != nil {
		return DayReminders{}, err
	}
	progressTokens, err := s.activeShareTokensFor(ctx, ShareProgress, caseIDs)
	if err != nil {
		return DayReminders{}, err
	}
	clientNames, err := s.clientNames(ctx, caseIDs)
	if err != nil {
		return DayReminders{}, err
	}
	reminders := DayReminders{Crews: make([]CrewReminder, 0, len(assignments)), Appointments: make([]AppointmentReminder, 0, len(appointments))}
	for _, a := range assignments {
		reminders.Crews = append(reminders.Crews, CrewReminder{CrewAssignment: a, ShareToken: crewTokens[a.ID]})
	}
	for _, appointment := range appointments {
		reminders.Appointments = append(reminders.Appointments, AppointmentReminder{
			Appointment:   appointment,
			ClientName:    clientNames[appointment.CaseID],
			Address:       appointment.CaseAddress,
			ProgressToken: progressTokens[appointment.CaseID],
		})
	}
	return reminders, nil
}

func (s *Store) activeShareTokensFor(ctx context.Context, kind ShareKind, targetIDs []int64) (map[int64]string, error) {
	tokens := map[int64]string{}
	if len(targetIDs) == 0 {
		return tokens, nil
	}
	err := eachRow(ctx, s.db, "reminder share tokens",
		`SELECT target_id, token FROM share_links WHERE kind = ? AND target_id = ANY(?) AND revoked_at IS NULL ORDER BY created_at`,
		[]any{kind, targetIDs},
		func(row rowScanner) error {
			var targetID int64
			var token string
			if err := row.Scan(&targetID, &token); err != nil {
				return err
			}
			tokens[targetID] = token
			return nil
		})
	return tokens, err
}

func (s *Store) clientNames(ctx context.Context, caseIDs []int64) (map[int64]string, error) {
	names := map[int64]string{}
	if len(caseIDs) == 0 {
		return names, nil
	}
	err := eachRow(ctx, s.db, "client names", `SELECT id, client_name FROM cases WHERE id = ANY(?)`, []any{caseIDs},
		func(row rowScanner) error {
			var id int64
			var name string
			if err := row.Scan(&id, &name); err != nil {
				return err
			}
			names[id] = name
			return nil
		})
	return names, err
}
