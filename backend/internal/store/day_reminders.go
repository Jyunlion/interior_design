package store

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"
)

type CrewReminder struct {
	CrewAssignment
	ShareToken string             `json:"shareToken"`
	Work       []CrewMessageItem  `json:"work"`
	Selections CrewSelectionCount `json:"selections"`
	SentAt     *time.Time         `json:"sentAt"`

	CrewDrawingNames
}

type AppointmentReminder struct {
	Appointment
	ClientName    string `json:"clientName"`
	ClientPhone   string `json:"clientPhone"`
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
	var assignments []CrewAssignment
	var appointments []Appointment
	err := s.concurrently(ctx,
		func(ctx context.Context) (err error) {
			assignments, err = s.queryCrewAssignments(ctx, `NOT c.is_sample AND c.archived_at IS NULL AND a.starts_on <= ? AND a.ends_on >= ? AND a.done_at IS NULL`, day, day)
			assignments = slices.DeleteFunc(assignments, func(a CrewAssignment) bool { return a.StartsOn != day || !a.HasWorkingDay() })
			return err
		},
		func(ctx context.Context) (err error) {
			appointments, err = s.ListVisitsBetween(ctx, day, day)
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
		if appointment.IntakeID == 0 {
			caseIDs = append(caseIDs, appointment.CaseID)
		}
	}
	var crewTokens, progressTokens map[int64]string
	var clients map[int64]clientContact
	var crewWork map[crewWorkKey][]CrewWorkItem
	var selections byCase[Selection]
	var drawings byCase[tradeDrawing]
	var sends map[int64]crewDatesSend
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
			drawings, err = s.latestDrawings(ctx, crewCaseIDs)
			return err
		},
		func(ctx context.Context) (err error) {
			sends, err = s.latestCrewDateSends(ctx, assignmentIDs)
			return err
		})
	if err != nil {
		return DayReminders{}, err
	}
	reminders := DayReminders{Crews: make([]CrewReminder, 0, len(assignments)), Appointments: make([]AppointmentReminder, 0, len(appointments))}
	for _, a := range assignments {
		work := CrewMessageItems(a.MarkExtraPay(crewWork[workKeyFor(a.CaseID, a.Trade)]))
		reminders.Crews = append(reminders.Crews, CrewReminder{CrewAssignment: a, ShareToken: crewTokens[a.ID], SentAt: sentWithDates(sends, a), Work: work, Selections: countCrewSelections(crewSelectionsOf(selections.of(a.CaseID), a.Trade)), CrewDrawingNames: drawingNamesFor(drawings.of(a.CaseID), a.Trade)})
	}
	for _, appointment := range appointments {
		client := clients[appointment.CaseID]
		if appointment.IntakeID != 0 {
			client = clientContact{name: appointment.CaseName, phone: appointment.IntakePhone}
		}
		reminders.Appointments = append(reminders.Appointments, AppointmentReminder{
			Appointment:   appointment,
			ClientName:    client.name,
			ClientPhone:   client.phone,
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
