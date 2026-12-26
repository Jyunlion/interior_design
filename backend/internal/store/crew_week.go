package store

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewWeekState string

const (
	CrewWeekReschedule CrewWeekState = "reschedule"
	CrewWeekChanged    CrewWeekState = "changed"
	CrewWeekUnsent     CrewWeekState = "unsent"
	CrewWeekSent       CrewWeekState = "sent"
	CrewWeekWorking    CrewWeekState = "working"
	CrewWeekConfirmed  CrewWeekState = "confirmed"

	crewWeekDays      = 7
	maxCrewDatesTold  = 50
	latestCrewDatesOf = `(SELECT DISTINCT ON (d.crew_assignment_id) d.crew_assignment_id, d.starts_on, d.ends_on, d.sent_at FROM crew_date_sends d ORDER BY d.crew_assignment_id, d.sent_at DESC)`
)

var crewWeekStates = []CrewWeekState{CrewWeekReschedule, CrewWeekChanged, CrewWeekUnsent, CrewWeekSent, CrewWeekWorking, CrewWeekConfirmed}

type CrewWeekVisit struct {
	ID          int64           `json:"id"`
	CaseID      int64           `json:"caseId"`
	CaseName    string          `json:"caseName"`
	CaseAddress string          `json:"caseAddress"`
	Trade       string          `json:"trade"`
	WorkHours   string          `json:"workHours"`
	OffDays     []domain.OffDay `json:"offDays"`
	CoverHolds  []CoverHold     `json:"coverHolds,omitempty"`
	State       CrewWeekState   `json:"state"`
	ByPhone     bool            `json:"byPhone,omitempty"`
	Before      *CrewDates      `json:"before,omitempty"`
	SentAt      *time.Time      `json:"sentAt"`
	SeenAt      *time.Time      `json:"seenAt"`
	ShareToken  string          `json:"shareToken"`
	CrewDates
}

type CrewWeekPerson struct {
	Key           string          `json:"key"`
	Name          string          `json:"name"`
	Phone         string          `json:"phone"`
	ContactID     int64           `json:"contactId,omitempty"`
	ScheduleToken string          `json:"scheduleToken"`
	State         CrewWeekState   `json:"state"`
	SentAt        *time.Time      `json:"sentAt"`
	Visits        []CrewWeekVisit `json:"visits"`

	phones []string
}

type CrewWeek struct {
	From   string           `json:"from"`
	To     string           `json:"to"`
	People []CrewWeekPerson `json:"people"`
}

type CrewWeekLinksInput struct {
	From string `json:"from"`
}

type CrewDatesTold struct {
	ID       int64  `json:"id"`
	StartsOn string `json:"startsOn"`
	EndsOn   string `json:"endsOn"`
}

type CrewDatesToldInput struct {
	Visits []CrewDatesTold `json:"visits"`
}

type CrewDatesUntoldInput struct {
	VisitIDs []int64   `json:"visitIds"`
	SentAt   time.Time `json:"sentAt"`
}

type CrewDatesToldResult struct {
	SentAt time.Time `json:"sentAt"`
}

type crewDatesSend struct {
	CrewDates
	sentAt time.Time
}

type crewWeekContact struct {
	id    int64
	name  string
	phone string
	token string
}

func (s *Store) CrewWeek(ctx context.Context, from string) (CrewWeek, error) {
	monday, err := time.Parse(time.DateOnly, from)
	if err != nil {
		return CrewWeek{}, fmt.Errorf("%w: week must start on a YYYY-MM-DD date", ErrInvalid)
	}
	week := CrewWeek{From: from, To: monday.AddDate(0, 0, crewWeekDays-1).Format(time.DateOnly), People: []CrewWeekPerson{}}
	today := s.today()
	assignments, err := s.queryCrewAssignments(ctx,
		`NOT c.is_sample AND c.archived_at IS NULL AND a.done_at IS NULL AND a.ends_on >= ? AND ((a.starts_on <= ? AND a.ends_on >= ?)
		 OR EXISTS (SELECT 1 FROM `+latestCrewDatesOf+` told WHERE told.crew_assignment_id = a.id AND told.starts_on <= ? AND told.ends_on >= ?))`,
		today, week.To, week.From, week.To, week.From)
	if err != nil {
		return CrewWeek{}, err
	}
	ids := make([]int64, 0, len(assignments))
	for _, a := range assignments {
		ids = append(ids, a.ID)
	}
	var sends map[int64]crewDatesSend
	var contacts map[int64]crewWeekContact
	var tokens map[int64]string
	err = s.concurrently(ctx,
		func(ctx context.Context) (err error) {
			sends, err = s.latestCrewDateSends(ctx, ids)
			return err
		},
		func(ctx context.Context) (err error) {
			contacts, err = s.crewWeekContacts(ctx, ids)
			return err
		},
		func(ctx context.Context) (err error) {
			tokens, err = s.activeShareTokensFor(ctx, ShareCrew, ids)
			return err
		})
	if err != nil {
		return CrewWeek{}, err
	}
	for _, a := range assignments {
		visit := crewWeekVisit(a, sends, today)
		visit.ShareToken = tokens[a.ID]
		if a.worksBetween(week.From, week.To) || visit.State == CrewWeekChanged && sends[a.ID].overlaps(week.From, week.To) {
			week.add(a, visit, contacts[a.ID])
		}
	}
	for i := range week.People {
		week.People[i].settle()
	}
	return week, nil
}

func (dates CrewDates) overlaps(from, to string) bool {
	return dates.StartsOn <= to && dates.EndsOn >= from
}

func (a CrewAssignment) worksBetween(from, to string) bool {
	first, last := max(a.StartsOn, from), min(a.EndsOn, to)
	off := map[string]bool{}
	for _, day := range a.OffDays {
		off[day.Date] = true
	}
	for day := first; day <= last; day = shiftDate(day, 1) {
		if !off[day] {
			return true
		}
	}
	return false
}

func crewWeekVisit(a CrewAssignment, sends map[int64]crewDatesSend, today string) CrewWeekVisit {
	dates := CrewDates{StartsOn: a.StartsOn, EndsOn: a.EndsOn}
	visit := CrewWeekVisit{ID: a.ID, CaseID: a.CaseID, CaseName: a.CaseName, CaseAddress: a.CaseAddress, Trade: a.Trade, WorkHours: a.WorkHours, OffDays: a.OffDays, CoverHolds: a.CoverHolds, SeenAt: a.DatesSeenAt, CrewDates: dates}
	send, sent := sends[a.ID]
	if sent {
		visit.SentAt = &send.sentAt
	}
	switch {
	case a.Reschedule != nil:
		visit.State = CrewWeekReschedule
	case a.ConfirmedAt != nil:
		visit.State, visit.ByPhone = CrewWeekConfirmed, a.ByPhone
	case a.StartsOn < today:
		visit.State = CrewWeekWorking
	case sent && (send.CrewDates == dates || a.DatesSeenAt != nil):
		visit.State = CrewWeekSent
	case a.DateChange != nil && a.DatesSeenAt == nil:
		visit.State, visit.Before = CrewWeekChanged, a.DateChange
	case sent:
		visit.State, visit.Before = CrewWeekChanged, &send.CrewDates
	default:
		visit.State = CrewWeekUnsent
	}
	return visit
}

func (week *CrewWeek) add(a CrewAssignment, visit CrewWeekVisit, contact crewWeekContact) {
	name, digits := crewNameText(a.CrewName), phoneDigits(a.CrewPhone)
	for i := range week.People {
		person := &week.People[i]
		if person.is(contact.id, name, digits) {
			person.Visits = append(person.Visits, visit)
			person.phones = append(person.phones, digits)
			person.Phone = cmp.Or(person.Phone, a.CrewPhone)
			person.Name = cmp.Or(person.Name, name)
			return
		}
	}
	person := CrewWeekPerson{Key: fmt.Sprintf("visit-%d", visit.ID), Name: name, Phone: a.CrewPhone, Visits: []CrewWeekVisit{visit}, phones: []string{digits}}
	if contact.id != 0 {
		person.Key, person.ContactID, person.ScheduleToken = fmt.Sprintf("contact-%d", contact.id), contact.id, contact.token
		person.Name, person.Phone = contact.name, cmp.Or(contact.phone, a.CrewPhone)
	}
	week.People = append(week.People, person)
}

func (person *CrewWeekPerson) is(contactID int64, name, digits string) bool {
	if contactID != 0 || person.ContactID != 0 {
		return person.ContactID == contactID
	}
	return name != "" && person.Name == name || digits != "" && slices.Contains(person.phones, digits)
}

func (person *CrewWeekPerson) settle() {
	first := slices.IndexFunc(crewWeekStates, func(state CrewWeekState) bool {
		return slices.ContainsFunc(person.Visits, func(visit CrewWeekVisit) bool { return visit.State == state })
	})
	person.State = crewWeekStates[first]
	for _, visit := range person.Visits {
		if visit.SentAt != nil && (person.SentAt == nil || visit.SentAt.After(*person.SentAt)) {
			person.SentAt = visit.SentAt
		}
	}
	if person.Name == "" {
		person.Name = strings.TrimSpace(person.Visits[0].Trade) + "師傅"
	}
}

func (s *Store) latestCrewDateSends(ctx context.Context, ids []int64) (map[int64]crewDatesSend, error) {
	sends := map[int64]crewDatesSend{}
	if len(ids) == 0 {
		return sends, nil
	}
	err := eachRow(ctx, s.db, "crew date sends",
		`SELECT told.crew_assignment_id, told.starts_on, told.ends_on, told.sent_at FROM `+latestCrewDatesOf+` told WHERE told.crew_assignment_id = ANY(?)`, []any{ids},
		func(row rowScanner) error {
			var id int64
			var send crewDatesSend
			var sentAt string
			if err := row.Scan(&id, &send.StartsOn, &send.EndsOn, &sentAt); err != nil {
				return err
			}
			send.sentAt = mustParseTime(sentAt)
			sends[id] = send
			return nil
		})
	return sends, err
}

func (s *Store) crewWeekContacts(ctx context.Context, ids []int64) (map[int64]crewWeekContact, error) {
	contacts := map[int64]crewWeekContact{}
	if len(ids) == 0 {
		return contacts, nil
	}
	err := eachRow(ctx, s.db, "crew week contacts",
		`SELECT DISTINCT ON (a.id) a.id, k.id, k.name, k.phone, COALESCE(k.schedule_token, '')
		 FROM crew_assignments a JOIN crew_contacts k ON `+crewContactMatch+`
		 WHERE a.id = ANY(?)
		 ORDER BY a.id, (a.crew_name = k.name OR a.crew_name = ANY(`+crewAliasesOf+`)) DESC, k.id`, []any{ids},
		func(row rowScanner) error {
			var id int64
			var contact crewWeekContact
			if err := row.Scan(&id, &contact.id, &contact.name, &contact.phone, &contact.token); err != nil {
				return err
			}
			contacts[id] = contact
			return nil
		})
	return contacts, err
}

func (s *Store) EnsureCrewWeekLinks(ctx context.Context, input CrewWeekLinksInput) (CrewWeek, error) {
	week, err := s.CrewWeek(ctx, input.From)
	if err != nil {
		return CrewWeek{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		for _, person := range week.People {
			if err := ensureCrewScheduleToken(ctx, tx, person, now); err != nil {
				return err
			}
			for _, visit := range person.Visits {
				if visit.ShareToken != "" {
					continue
				}
				if _, err := ensureShareLink(ctx, tx, visit.CaseID, ShareCrew, visit.ID, now); err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err != nil {
		return CrewWeek{}, err
	}
	return s.CrewWeek(ctx, input.From)
}

func ensureCrewScheduleToken(ctx context.Context, tx *Tx, person CrewWeekPerson, now string) error {
	if person.ContactID == 0 || person.ScheduleToken != "" {
		return nil
	}
	token, err := randomToken()
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE crew_contacts SET schedule_token = ?, schedule_last_opened_at = NULL, updated_at = ? WHERE id = ? AND schedule_token IS NULL`, token, now, person.ContactID); err != nil {
		return fmt.Errorf("ensure crew schedule link: %w", err)
	}
	return nil
}

func (s *Store) RecordCrewDatesTold(ctx context.Context, input CrewDatesToldInput) (CrewDatesToldResult, error) {
	if len(input.Visits) == 0 || len(input.Visits) > maxCrewDatesTold {
		return CrewDatesToldResult{}, fmt.Errorf("%w: which visits were sent is required", ErrInvalid)
	}
	now := s.timestamp()
	err := s.inTx(ctx, func(tx *Tx) error {
		for _, visit := range input.Visits {
			dates, err := CrewAssignmentInput{Trade: "-", StartsOn: visit.StartsOn, EndsOn: visit.EndsOn}.normalized()
			if err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx,
				`INSERT INTO crew_date_sends (crew_assignment_id, starts_on, ends_on, sent_at) SELECT id, ?, ?, ? FROM crew_assignments WHERE id = ?
				 ON CONFLICT (crew_assignment_id, sent_at) DO UPDATE SET starts_on = EXCLUDED.starts_on, ends_on = EXCLUDED.ends_on`,
				dates.StartsOn, dates.EndsOn, now, visit.ID); err != nil {
				return fmt.Errorf("record crew dates told: %w", err)
			}
		}
		return nil
	})
	return CrewDatesToldResult{SentAt: mustParseTime(now)}, err
}

func (s *Store) ForgetCrewDatesTold(ctx context.Context, input CrewDatesUntoldInput) error {
	if _, err := s.db.ExecContext(ctx,
		`DELETE FROM crew_date_sends WHERE crew_assignment_id = ANY(?) AND sent_at = ?`, input.VisitIDs, formatTime(input.SentAt)); err != nil {
		return fmt.Errorf("forget crew dates told: %w", err)
	}
	return nil
}

func sentWithDates(sends map[int64]crewDatesSend, a CrewAssignment) *time.Time {
	send, sent := sends[a.ID]
	if !sent || send.CrewDates != (CrewDates{StartsOn: a.StartsOn, EndsOn: a.EndsOn}) {
		return nil
	}
	return &send.sentAt
}
