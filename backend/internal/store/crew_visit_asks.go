package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type VisitAskAnswer string

const (
	VisitAskYes        VisitAskAnswer = "yes"
	VisitAskNo         VisitAskAnswer = "no"
	VisitAskOtherDates VisitAskAnswer = "other_dates"
)

type VisitAskState string

const (
	VisitAskOpen    VisitAskState = "open"
	VisitAskChosen  VisitAskState = "chosen"
	VisitAskFilled  VisitAskState = "filled"
	VisitAskChanged VisitAskState = "changed"
	VisitAskOff     VisitAskState = "off"
	VisitAskOver    VisitAskState = "over"
)

const (
	maxVisitAsksAtOnce   = 20
	maxVisitAsks         = 100
	maxVisitAskNoteRunes = 200
)

type VisitAsk struct {
	ID        int64  `json:"id"`
	ContactID int64  `json:"contactId"`
	CrewName  string `json:"crewName"`
	CrewDates
	ShareToken     string         `json:"shareToken"`
	SentAt         *time.Time     `json:"sentAt"`
	OpenedAt       *time.Time     `json:"openedAt"`
	Answer         VisitAskAnswer `json:"answer"`
	AnswerStartsOn string         `json:"answerStartsOn"`
	AnswerEndsOn   string         `json:"answerEndsOn"`
	Note           string         `json:"note"`
	AnsweredAt     *time.Time     `json:"answeredAt"`
	ToldAt         *time.Time     `json:"toldAt"`
	ByPhone        bool           `json:"byPhone,omitempty"`

	question visitQuestion
	someDays bool
}

type visitQuestion struct {
	visitID  int64
	replaces string
	CrewDates
}

type CaseVisitAsk struct {
	AssignmentID int64  `json:"assignmentId"`
	Trade        string `json:"trade"`
	Replaces     string `json:"replaces"`
	CrewDates
	CrewName       string         `json:"crewName"`
	SentAt         *time.Time     `json:"sentAt"`
	Answer         VisitAskAnswer `json:"answer"`
	AnswerStartsOn string         `json:"answerStartsOn"`
	AnswerEndsOn   string         `json:"answerEndsOn"`
	Note           string         `json:"note"`
	AnsweredAt     *time.Time     `json:"answeredAt"`
	ByPhone        bool           `json:"byPhone,omitempty"`
}

type StandInPhoneInput struct {
	ContactID int64          `json:"contactId"`
	Answer    VisitAskAnswer `json:"answer"`
}

type VisitAsksInput struct {
	CrewContactIDs []int64 `json:"crewContactIds"`
}

type VisitAnswersSeenInput struct {
	Until time.Time `json:"until"`
}

type VisitAnswerInput struct {
	Answer   VisitAskAnswer `json:"answer"`
	StartsOn string         `json:"startsOn"`
	Note     string         `json:"note"`
}

type VisitAskSheet struct {
	State    VisitAskState `json:"state"`
	Trade    string        `json:"trade"`
	CrewName string        `json:"crewName"`
	Location string        `json:"location"`
	CrewDates
	Answer         VisitAskAnswer `json:"answer"`
	AnswerStartsOn string         `json:"answerStartsOn"`
	AnswerEndsOn   string         `json:"answerEndsOn"`
	Note           string         `json:"note"`
	AnsweredAt     *time.Time     `json:"answeredAt"`
	LaterDays      []string       `json:"laterDays,omitempty"`
	BookedDays     []string       `json:"bookedDays,omitempty"`
}

func questionOf(visit CrewAssignment) visitQuestion {
	return visitQuestion{visitID: visit.ID, replaces: visit.CrewName, CrewDates: CrewDates{StartsOn: visit.StartsOn, EndsOn: visit.EndsOn}}
}

func (ask VisitAsk) offered() CrewDates {
	return CrewDates{StartsOn: ask.AnswerStartsOn, EndsOn: ask.AnswerEndsOn}
}

func (s *Store) AskCrewsForVisit(ctx context.Context, place StandInPlace, input VisitAsksInput) error {
	contactIDs := slices.Compact(slices.Sorted(slices.Values(input.CrewContactIDs)))
	if len(contactIDs) == 0 || len(contactIDs) > maxVisitAsksAtOnce {
		return fmt.Errorf("%w: ask 1 to 20 crews about a visit", ErrInvalid)
	}
	need, err := s.openNeed(ctx, place)
	if err != nil {
		return err
	}
	visit, visitID := need.visit, place.VisitID
	c, err := s.GetCase(ctx, visit.CaseID)
	if err != nil {
		return err
	}
	if domain.RevealsHome(visit.Trade, c.Address, c.ClientName, c.ClientPhone) {
		return fmt.Errorf("%w: the trade of a visit names the client", ErrInvalid)
	}
	return s.inTx(ctx, func(tx *Tx) error {
		var asked int
		if err := tx.QueryRowContext(ctx, `SELECT (SELECT COUNT(*) FROM crew_visit_asks WHERE crew_assignment_id = a.id) FROM crew_assignments a WHERE a.id = ? FOR UPDATE`, visitID).Scan(&asked); err != nil {
			return notFoundIfNoRows(err)
		}
		if asked+len(contactIDs) > maxVisitAsks {
			return fmt.Errorf("%w: too many crews asked about a visit", ErrInvalid)
		}
		for _, contactID := range contactIDs {
			if err := s.askCrewForVisit(ctx, tx, need, contactID); err != nil {
				return err
			}
		}
		return nil
	})
}

func (s *Store) askCrewForVisit(ctx context.Context, tx *Tx, need visitNeed, contactID int64) error {
	now := s.timestamp()
	ask, err := visitAskOf(ctx, tx, need, contactID, now)
	if err != nil {
		return err
	}
	_, err = ensureShareLink(ctx, tx, need.visit.CaseID, ShareCrewAsk, ask.ID, now)
	return err
}

func visitAskOf(ctx context.Context, tx *Tx, need visitNeed, contactID int64, now string) (VisitAsk, error) {
	question := need.question()
	ask := VisitAsk{ContactID: contactID, CrewDates: question.CrewDates, question: question, someDays: need.someDays()}
	err := tx.QueryRowContext(ctx,
		`INSERT INTO crew_visit_asks (case_id, crew_assignment_id, crew_contact_id, crew_name, replaces, starts_on, ends_on, some_days, created_at)
		 SELECT ?, ?, k.id, k.name, ?, ?, ?, ?, ? FROM crew_contacts k WHERE k.id = ?
		 ON CONFLICT (crew_assignment_id, crew_contact_id, starts_on, ends_on, replaces) DO UPDATE SET crew_name = excluded.crew_name, some_days = excluded.some_days RETURNING id, crew_name`,
		need.visit.CaseID, need.visit.ID, question.replaces, question.StartsOn, question.EndsOn, need.someDays(), now, contactID).Scan(&ask.ID, &ask.CrewName)
	return ask, notFoundIfNoRows(err)
}

func (s *Store) visitAsks(ctx context.Context, visitID int64) ([]VisitAsk, error) {
	asks := []VisitAsk{}
	err := eachRow(ctx, s.db, "visit asks",
		`SELECT q.id, COALESCE(q.crew_contact_id, 0), q.crew_name, q.crew_assignment_id, q.replaces, q.starts_on, q.ends_on, q.answer, q.answer_starts_on, q.answer_ends_on, q.answer_note, q.answered_at, q.told_at, q.by_phone, q.some_days,
		   COALESCE(l.token, ''), l.sent_at, l.last_opened_at
		 FROM crew_visit_asks q LEFT JOIN share_links l ON l.kind = '`+string(ShareCrewAsk)+`' AND l.target_id = q.id AND l.case_id = q.case_id AND l.revoked_at IS NULL
		 WHERE q.crew_assignment_id = ? ORDER BY q.id`, []any{visitID},
		func(row rowScanner) error {
			var ask VisitAsk
			var answeredAt, toldAt, sentAt, openedAt sql.NullString
			if err := row.Scan(&ask.ID, &ask.ContactID, &ask.CrewName, &ask.question.visitID, &ask.question.replaces, &ask.question.StartsOn, &ask.question.EndsOn, &ask.Answer, &ask.AnswerStartsOn, &ask.AnswerEndsOn, &ask.Note,
				&answeredAt, &toldAt, &ask.ByPhone, &ask.someDays, &ask.ShareToken, &sentAt, &openedAt); err != nil {
				return err
			}
			ask.CrewDates = ask.question.CrewDates
			ask.AnsweredAt, ask.ToldAt, ask.SentAt, ask.OpenedAt = parseTime(answeredAt), parseTime(toldAt), parseTime(sentAt), parseTime(openedAt)
			asks = append(asks, ask)
			return nil
		})
	return asks, err
}

func (s *Store) listVisitAsks(ctx context.Context, scope caseScope) (byCase[CaseVisitAsk], error) {
	where, args := scope.filter("q.case_id")
	asks := byCase[CaseVisitAsk]{}
	err := eachRow(ctx, s.db, "case visit asks",
		`SELECT q.case_id, q.crew_assignment_id, a.trade, q.replaces, q.starts_on, q.ends_on, q.crew_name, l.sent_at, q.answer, q.answer_starts_on, q.answer_ends_on, q.answer_note, q.answered_at, q.by_phone
		 FROM crew_visit_asks q JOIN crew_assignments a ON a.id = q.crew_assignment_id
		 LEFT JOIN share_links l ON l.kind = '`+string(ShareCrewAsk)+`' AND l.target_id = q.id AND l.case_id = q.case_id AND l.sent_at IS NOT NULL
		 WHERE (l.sent_at IS NOT NULL OR q.by_phone) AND `+where+` ORDER BY q.id`, args,
		func(row rowScanner) error {
			var caseID int64
			var ask CaseVisitAsk
			var sentAt, answeredAt sql.NullString
			if err := row.Scan(&caseID, &ask.AssignmentID, &ask.Trade, &ask.Replaces, &ask.StartsOn, &ask.EndsOn, &ask.CrewName, &sentAt, &ask.Answer, &ask.AnswerStartsOn, &ask.AnswerEndsOn, &ask.Note, &answeredAt, &ask.ByPhone); err != nil {
				return err
			}
			ask.SentAt, ask.AnsweredAt = parseTime(sentAt), parseTime(answeredAt)
			asks.add(caseID, ask)
			return nil
		})
	return asks, err
}

func (s *Store) MarkVisitAnswersSeen(ctx context.Context, place StandInPlace, input VisitAnswersSeenInput) error {
	visitID, until := place.VisitID, formatTime(input.Until)
	if _, err := s.db.ExecContext(ctx, `UPDATE crew_visit_asks SET seen_at = ? WHERE crew_assignment_id = ? AND answered_at <= ? AND COALESCE(seen_at, '') < ?`, until, visitID, until, until); err != nil {
		return fmt.Errorf("mark visit answers seen: %w", err)
	}
	return nil
}

func (s *Store) askedVisit(ctx context.Context, askID int64) (VisitAsk, visitNeed, error) {
	var visitID int64
	if err := s.db.QueryRowContext(ctx, `SELECT crew_assignment_id FROM crew_visit_asks WHERE id = ?`, askID).Scan(&visitID); err != nil {
		return VisitAsk{}, visitNeed{}, notFoundIfNoRows(err)
	}
	var asks []VisitAsk
	var visit CrewAssignment
	var reports visitReports
	if err := s.Together(ctx, readOf(&asks, visitID, s.visitAsks), readOf(&visit, visitID, s.CrewAssignmentAlone), readOf(&reports, visitID, s.visitReports)); err != nil {
		return VisitAsk{}, visitNeed{}, err
	}
	index := slices.IndexFunc(asks, func(ask VisitAsk) bool { return ask.ID == askID })
	if index < 0 {
		return VisitAsk{}, visitNeed{}, ErrNotFound
	}
	need, err := needOf(visit, reports, asks[index].picks(reports), s.today())
	if errors.Is(err, ErrInvalid) {
		err = nil
	}
	return asks[index], need, err
}

func (ask VisitAsk) stateFor(need visitNeed, today string) VisitAskState {
	visit := need.visit
	switch {
	case visit.CalledOffAt != nil:
		return VisitAskOff
	case visit.CrewName == ask.CrewName:
		return VisitAskChosen
	case visit.CrewName != ask.question.replaces || visit.DoneAt != nil:
		return VisitAskFilled
	case ask.question != need.question():
		return VisitAskChanged
	case visit.EndsOn < today:
		return VisitAskOver
	default:
		return VisitAskOpen
	}
}

func (s *Store) VisitAskSheet(ctx context.Context, askID int64) (VisitAskSheet, error) {
	ask, need, err := s.askedVisit(ctx, askID)
	if err != nil {
		return VisitAskSheet{}, err
	}
	visit := need.visit
	sheet := VisitAskSheet{State: ask.stateFor(need, s.today()), Trade: visit.Trade, CrewName: ask.CrewName, Location: domain.DistrictOf(visit.CaseAddress), CrewDates: ask.question.CrewDates,
		Answer: ask.Answer, AnswerStartsOn: ask.AnswerStartsOn, AnswerEndsOn: ask.AnswerEndsOn, Note: ask.Note, AnsweredAt: ask.AnsweredAt}
	if ask.ByPhone {
		sheet.Answer, sheet.AnsweredAt = "", nil
	}
	if sheet.State != VisitAskOpen {
		return sheet, nil
	}
	if sheet.LaterDays, err = s.laterDays(ctx, visit, sheet.StartsOn); err != nil {
		return sheet, err
	}
	sheet.BookedDays, err = s.bookedDaysAround(ctx, ask)
	return sheet, err
}

const (
	bookedDaysBefore = 7
	bookedDaysAfter  = 14
)

func (s *Store) bookedDaysAround(ctx context.Context, ask VisitAsk) ([]string, error) {
	first, err := time.Parse(time.DateOnly, ask.question.StartsOn)
	if err != nil {
		return nil, fmt.Errorf("parse asked day: %w", err)
	}
	from := max(s.today(), first.AddDate(0, 0, -bookedDaysBefore).Format(time.DateOnly))
	until := first.AddDate(0, 0, bookedDaysAfter).Format(time.DateOnly)
	visits, err := s.crewScheduleVisits(ctx, ask.ContactID, from)
	if err != nil {
		return nil, err
	}
	booked := map[string]bool{}
	for _, visit := range visits {
		if visit.Done || visit.CalledOff || visit.ID == ask.question.visitID {
			continue
		}
		if err := addWorkedDays(booked, visit, from, until); err != nil {
			return nil, err
		}
	}
	return slices.Sorted(maps.Keys(booked)), nil
}

func addWorkedDays(booked map[string]bool, visit CrewScheduleVisit, from, until string) error {
	day, err := time.Parse(time.DateOnly, max(visit.StartsOn, from))
	if err != nil {
		return fmt.Errorf("parse booked day: %w", err)
	}
	for ; day.Format(time.DateOnly) <= min(visit.EndsOn, until); day = day.AddDate(0, 0, 1) {
		date := day.Format(time.DateOnly)
		if !slices.ContainsFunc(visit.ScheduleOffDays, func(off domain.OffDay) bool { return off.Date == date }) {
			booked[date] = true
		}
	}
	return nil
}

func (s *Store) laterDays(ctx context.Context, visit CrewAssignment, startsOn string) ([]string, error) {
	calendar, err := s.caseCalendar(ctx, s.db, visit.CaseID)
	if err != nil {
		return nil, err
	}
	calendar = calendar.ForCrew(visit.SundayWork)
	from := s.today()
	if startsOn >= from {
		if from, err = calendar.NextWorkingDay(startsOn); err != nil {
			return nil, err
		}
	}
	return calendar.LaterDays(from)
}

func (s *Store) normalizedVisitAnswer(ctx context.Context, visit CrewAssignment, input VisitAnswerInput) (VisitAnswerInput, CrewDates, error) {
	input.Note = strings.TrimSpace(input.Note)
	if tooLong(input.Note, maxVisitAskNoteRunes) {
		return input, CrewDates{}, fmt.Errorf("%w: the note of a visit answer is too long", ErrInvalid)
	}
	switch input.Answer {
	case VisitAskYes, VisitAskNo:
		return input, CrewDates{}, nil
	case VisitAskOtherDates:
		dates, err := s.offeredDates(ctx, visit, input.StartsOn)
		return input, dates, err
	default:
		return input, CrewDates{}, fmt.Errorf("%w: unknown visit answer", ErrInvalid)
	}
}

func (s *Store) offeredDates(ctx context.Context, visit CrewAssignment, startsOn string) (CrewDates, error) {
	if _, err := time.Parse(time.DateOnly, startsOn); err != nil || startsOn < s.today() || startsOn == visit.StartsOn {
		return CrewDates{}, fmt.Errorf("%w: pick another day the crew can come", ErrInvalid)
	}
	calendar, err := s.caseCalendar(ctx, s.db, visit.CaseID)
	if err != nil {
		return CrewDates{}, err
	}
	calendar = calendar.ForCrew(visit.SundayWork)
	if first, err := calendar.NextWorkingDay(startsOn); err != nil || first != startsOn {
		return CrewDates{}, fmt.Errorf("%w: nobody can work on the day the crew picked", ErrInvalid)
	}
	endsOn, err := keptDurationEnd(calendar, visit, startsOn)
	return CrewDates{StartsOn: startsOn, EndsOn: endsOn}, err
}

func (s *Store) AnswerVisitAsk(ctx context.Context, link ShareLink, input VisitAnswerInput) error {
	ask, need, err := s.askedVisit(ctx, link.TargetID)
	if err != nil {
		return err
	}
	if ask.stateFor(need, s.today()) != VisitAskOpen {
		return errVisitAskClosed
	}
	asked := need.visit
	asked.StartsOn, asked.EndsOn = need.dates().StartsOn, need.dates().EndsOn
	input, dates, err := s.normalizedVisitAnswer(ctx, asked, input)
	if err != nil {
		return err
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE crew_visit_asks q SET answer = ?, answer_starts_on = ?, answer_ends_on = ?, answer_note = ?, by_phone = FALSE, seen_at = CASE WHEN q.by_phone THEN NULL ELSE q.seen_at END,
		   answered_at = CASE WHEN NOT q.by_phone AND q.answer = ? AND q.answer_starts_on = ? AND q.answer_note = ? THEN q.answered_at ELSE ? END
		 FROM crew_assignments a WHERE q.id = ? AND a.id = q.crew_assignment_id AND a.crew_name = q.replaces`,
		input.Answer, dates.StartsOn, dates.EndsOn, input.Note, input.Answer, dates.StartsOn, input.Note, s.timestamp(), ask.ID)
	if err != nil {
		return fmt.Errorf("answer visit ask: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return errVisitAskClosed
	}
	return nil
}

func revokeVisitAskLinks(ctx context.Context, tx *Tx, visitID int64, now string) error {
	_, err := tx.ExecContext(ctx, `UPDATE share_links SET revoked_at = ? WHERE kind = ? AND revoked_at IS NULL AND target_id IN (SELECT id FROM crew_visit_asks WHERE crew_assignment_id = ?)`, now, ShareCrewAsk, visitID)
	if err != nil {
		return fmt.Errorf("revoke visit ask links: %w", err)
	}
	return nil
}

type StandInAnswer struct {
	AssignmentID int64  `json:"assignmentId"`
	Trade        string `json:"trade"`
	CrewName     string `json:"crewName"`
	CrewDates
	Answer         VisitAskAnswer `json:"answer"`
	AnswerStartsOn string         `json:"answerStartsOn,omitempty"`
}

type standInAnswerScan struct {
	AssignmentID int64  `json:"assignmentId"`
	Trade        string `json:"trade"`
	CrewName     string `json:"crewName"`
	crewDatesScan
	Asked          CrewDates      `json:"asked"`
	Reported       bool           `json:"reported"`
	SomeDays       bool           `json:"someDays"`
	Answer         VisitAskAnswer `json:"answer"`
	AnswerStartsOn string         `json:"answerStartsOn"`
}

const unseenStandInAnswers = `crew_visit_asks q JOIN ` + siteVisits + ` ka ON ka.id = q.crew_assignment_id
	WHERE q.case_id = cases.id AND q.answered_at > COALESCE(q.seen_at, '') AND ka.done_at IS NULL AND ka.crew_name = q.replaces`

var standInAnswersColumn = `(SELECT json_agg(json_build_object('assignmentId', ka.id, 'trade', ka.trade, 'crewName', q.crew_name, 'entersOn', ` + crewEntryDayOf("ka") + `, 'endsOn', ka.ends_on,
	'reported', ` + strings.ReplaceAll(crewReportedWork, "a.", "ka.") + `, 'someDays', q.some_days, 'asked', json_build_object('startsOn', q.starts_on, 'endsOn', q.ends_on), 'answer', q.answer, 'answerStartsOn', q.answer_starts_on) ORDER BY q.answered_at, q.id) FROM ` + unseenStandInAnswers + `)`

func standInAnswersOf(scans []standInAnswerScan, today string) []StandInAnswer {
	answers := []StandInAnswer{}
	for _, scan := range scans {
		dates := scan.dates()
		aboutTheRest := scan.Reported && scan.Asked.EndsOn == dates.EndsOn && scan.Asked.StartsOn > dates.StartsOn && scan.Asked.StartsOn >= today
		aboutSomeDays := scan.SomeDays && scan.Asked.StartsOn >= max(today, dates.StartsOn) && scan.Asked.EndsOn <= dates.EndsOn
		if aboutTheRest || aboutSomeDays {
			dates = scan.Asked
		}
		if dates == scan.Asked && dates.EndsOn >= today {
			answers = append(answers, StandInAnswer{AssignmentID: scan.AssignmentID, Trade: scan.Trade, CrewName: scan.CrewName, CrewDates: dates, Answer: scan.Answer, AnswerStartsOn: scan.AnswerStartsOn})
		}
	}
	return answers
}
