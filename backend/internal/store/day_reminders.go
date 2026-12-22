package store

import (
	"context"
	"fmt"
	"strings"
	"time"
)

type CrewReminder struct {
	CrewAssignment
	ShareToken string             `json:"shareToken"`
	Work       []CrewMessageItem  `json:"work"`
	Selections CrewSelectionCount `json:"selections"`
	Drawings   []string           `json:"drawings"`
}

type AppointmentReminder struct {
	Appointment
	ClientName    string `json:"clientName"`
	ClientPhone   string `json:"clientPhone"`
	Address       string `json:"caseAddress"`
	ProgressToken string `json:"progressToken"`
}

type CrewRequestReminder struct {
	CrewRequest
	CaseName string `json:"caseName"`
}

type DayReminders struct {
	Crews        []CrewReminder        `json:"crews"`
	Appointments []AppointmentReminder `json:"appointments"`
	CrewRequests []CrewRequestReminder `json:"crewRequests"`
}

func (s *Store) DayReminders(ctx context.Context, day string) (DayReminders, error) {
	if _, err := time.Parse(time.DateOnly, day); err != nil {
		return DayReminders{}, fmt.Errorf("%w: day must be YYYY-MM-DD", ErrInvalid)
	}
	var assignments []CrewAssignment
	var appointments []Appointment
	var crewRequests []CrewRequestReminder
	err := s.concurrently(ctx,
		func(ctx context.Context) (err error) {
			assignments, err = s.queryCrewAssignments(ctx, `c.archived_at IS NULL AND a.starts_on = ? AND a.done_at IS NULL`, day)
			return err
		},
		func(ctx context.Context) (err error) {
			appointments, err = s.ListAppointmentsBetween(ctx, day, day)
			return err
		},
		func(ctx context.Context) (err error) {
			crewRequests, err = s.crewRequestsNeededOn(ctx, day)
			return err
		})
	if err != nil {
		return DayReminders{}, err
	}
	assignmentIDs := make([]int64, 0, len(assignments))
	crewCaseIDs := make([]int64, 0, len(assignments))
	crewTrades := make([]string, 0, len(assignments))
	for _, a := range assignments {
		assignmentIDs = append(assignmentIDs, a.ID)
		crewCaseIDs = append(crewCaseIDs, a.CaseID)
		crewTrades = append(crewTrades, strings.TrimSpace(a.Trade))
	}
	caseIDs := make([]int64, 0, len(appointments))
	for _, appointment := range appointments {
		caseIDs = append(caseIDs, appointment.CaseID)
	}
	var crewTokens, progressTokens map[int64]string
	var clients map[int64]clientContact
	var crewWork map[crewWorkKey][]CrewWorkItem
	var selections byCase[Selection]
	var drawings byCase[tradeDrawing]
	err = s.concurrently(ctx,
		func(ctx context.Context) (err error) {
			crewTokens, err = s.activeShareTokensFor(ctx, ShareCrew, assignmentIDs)
			return err
		},
		func(ctx context.Context) (err error) {
			progressTokens, err = s.activeShareTokensFor(ctx, ShareProgress, caseIDs)
			return err
		},
		func(ctx context.Context) (err error) {
			clients, err = s.clientContacts(ctx, caseIDs)
			return err
		},
		func(ctx context.Context) (err error) {
			crewWork, err = s.crewWorkItems(ctx, crewCaseIDs, crewTrades)
			return err
		},
		func(ctx context.Context) (err error) {
			selections, err = s.selectionsForCases(ctx, crewCaseIDs)
			return err
		},
		func(ctx context.Context) (err error) {
			drawings, err = s.taggedDrawings(ctx, crewCaseIDs)
			return err
		})
	if err != nil {
		return DayReminders{}, err
	}
	reminders := DayReminders{Crews: make([]CrewReminder, 0, len(assignments)), Appointments: make([]AppointmentReminder, 0, len(appointments)), CrewRequests: crewRequests}
	for _, a := range assignments {
		work := CrewMessageItems(crewWork[workKeyFor(a.CaseID, a.Trade)])
		reminders.Crews = append(reminders.Crews, CrewReminder{CrewAssignment: a, ShareToken: crewTokens[a.ID], Work: work, Selections: countCrewSelections(crewSelectionsOf(selections.of(a.CaseID), a.Trade)), Drawings: drawingTitlesFor(drawings.of(a.CaseID), a.Trade)})
	}
	for _, appointment := range appointments {
		reminders.Appointments = append(reminders.Appointments, AppointmentReminder{
			Appointment:   appointment,
			ClientName:    clients[appointment.CaseID].name,
			ClientPhone:   clients[appointment.CaseID].phone,
			Address:       appointment.CaseAddress,
			ProgressToken: progressTokens[appointment.CaseID],
		})
	}
	return reminders, nil
}

func (s *Store) crewRequestsNeededOn(ctx context.Context, day string) ([]CrewRequestReminder, error) {
	reminders := []CrewRequestReminder{}
	err := eachRow(ctx, s.db, "crew requests needed on",
		`SELECT `+crewRequestColumns+`, c.name`+crewRequestFrom+` JOIN cases c ON c.id = r.case_id
		 WHERE c.archived_at IS NULL AND r.status = ? AND r.needed_on = ? ORDER BY r.case_id, r.id`,
		[]any{CrewRequestOpen, day},
		func(row rowScanner) error {
			var reminder CrewRequestReminder
			request, err := scanCrewRequest(scanWithTail{row: row, tail: []any{&reminder.CaseName}})
			if err != nil {
				return err
			}
			reminder.CrewRequest = request
			reminder.PhotoIDs = []int64{}
			reminders = append(reminders, reminder)
			return nil
		})
	return reminders, err
}

type scanWithTail struct {
	row  rowScanner
	tail []any
}

func (s scanWithTail) Scan(dest ...any) error {
	return s.row.Scan(append(dest, s.tail...)...)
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

type clientContact struct {
	name  string
	phone string
}

func (s *Store) clientContacts(ctx context.Context, caseIDs []int64) (map[int64]clientContact, error) {
	contacts := map[int64]clientContact{}
	if len(caseIDs) == 0 {
		return contacts, nil
	}
	err := eachRow(ctx, s.db, "client contacts", `SELECT id, client_name, client_phone FROM cases WHERE id = ANY(?)`, []any{caseIDs},
		func(row rowScanner) error {
			var id int64
			var contact clientContact
			if err := row.Scan(&id, &contact.name, &contact.phone); err != nil {
				return err
			}
			contacts[id] = contact
			return nil
		})
	return contacts, err
}
