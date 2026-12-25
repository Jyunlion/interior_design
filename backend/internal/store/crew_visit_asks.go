package store

import (
	"context"
	"database/sql"
	"fmt"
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

	question visitQuestion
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
}

func questionOf(visit CrewAssignment) visitQuestion {
	return visitQuestion{visitID: visit.ID, replaces: visit.CrewName, CrewDates: CrewDates{StartsOn: visit.StartsOn, EndsOn: visit.EndsOn}}
}

func (s *Store) AskCrewsForVisit(ctx context.Context, visitID int64, input VisitAsksInput) error {
	contactIDs := slices.Compact(slices.Sorted(slices.Values(input.CrewContactIDs)))
	if len(contactIDs) == 0 || len(contactIDs) > maxVisitAsksAtOnce {
		return fmt.Errorf("%w: ask 1 to 20 crews about a visit", ErrInvalid)
	}
	visit, err := s.CrewAssignmentAlone(ctx, visitID)
	if err != nil {
		return err
	}
	c, err := s.GetCase(ctx, visit.CaseID)
	if err != nil {
		return err
	}
	if domain.RevealsHome(visit.Trade, c.Address, c.ClientName, c.ClientPhone) {
		return fmt.Errorf("%w: the trade of a visit names the client", ErrInvalid)
	}
	if visit.DoneAt != nil || visit.CalledOffAt != nil {
		return errVisitNeedsNobody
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
			if err := s.askCrewForVisit(ctx, tx, visit, contactID); err != nil {
				return err
			}
		}
		return nil
	})
}

func (s *Store) askCrewForVisit(ctx context.Context, tx *Tx, visit CrewAssignment, contactID int64) error {
	question, now := questionOf(visit), s.timestamp()
	var askID int64
	err := tx.QueryRowContext(ctx,
		`INSERT INTO crew_visit_asks (case_id, crew_assignment_id, crew_contact_id, crew_name, replaces, starts_on, ends_on, created_at)
		 SELECT ?, ?, k.id, k.name, ?, ?, ?, ? FROM crew_contacts k WHERE k.id = ?
		 ON CONFLICT (crew_assignment_id, crew_contact_id, starts_on, ends_on, replaces) DO UPDATE SET crew_name = excluded.crew_name RETURNING id`,
		visit.CaseID, visit.ID, question.replaces, question.StartsOn, question.EndsOn, now, contactID).Scan(&askID)
	if err != nil {
		return notFoundIfNoRows(err)
	}
	_, err = ensureShareLink(ctx, tx, visit.CaseID, ShareCrewAsk, askID, now)
	return err
}

func (s *Store) visitAsks(ctx context.Context, visitID int64) ([]VisitAsk, error) {
	asks := []VisitAsk{}
	err := eachRow(ctx, s.db, "visit asks",
		`SELECT q.id, COALESCE(q.crew_contact_id, 0), q.crew_name, q.crew_assignment_id, q.replaces, q.starts_on, q.ends_on, q.answer, q.answer_starts_on, q.answer_ends_on, q.answer_note, q.answered_at, q.told_at,
		   COALESCE(l.token, ''), l.sent_at, l.last_opened_at
		 FROM crew_visit_asks q LEFT JOIN share_links l ON l.kind = '`+string(ShareCrewAsk)+`' AND l.target_id = q.id AND l.case_id = q.case_id AND l.revoked_at IS NULL
		 WHERE q.crew_assignment_id = ? ORDER BY q.id`, []any{visitID},
		func(row rowScanner) error {
			var ask VisitAsk
			var answeredAt, toldAt, sentAt, openedAt sql.NullString
			if err := row.Scan(&ask.ID, &ask.ContactID, &ask.CrewName, &ask.question.visitID, &ask.question.replaces, &ask.question.StartsOn, &ask.question.EndsOn, &ask.Answer, &ask.AnswerStartsOn, &ask.AnswerEndsOn, &ask.Note,
				&answeredAt, &toldAt, &ask.ShareToken, &sentAt, &openedAt); err != nil {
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
		`SELECT q.case_id, q.crew_assignment_id, a.trade, q.replaces, q.starts_on, q.ends_on, q.crew_name, l.sent_at, q.answer, q.answer_starts_on, q.answer_ends_on, q.answer_note, q.answered_at
		 FROM crew_visit_asks q JOIN crew_assignments a ON a.id = q.crew_assignment_id
		 JOIN share_links l ON l.kind = '`+string(ShareCrewAsk)+`' AND l.target_id = q.id AND l.case_id = q.case_id AND l.sent_at IS NOT NULL
		 WHERE `+where+` ORDER BY q.id`, args,
		func(row rowScanner) error {
			var caseID int64
			var ask CaseVisitAsk
			var sentAt, answeredAt sql.NullString
			if err := row.Scan(&caseID, &ask.AssignmentID, &ask.Trade, &ask.Replaces, &ask.StartsOn, &ask.EndsOn, &ask.CrewName, &sentAt, &ask.Answer, &ask.AnswerStartsOn, &ask.AnswerEndsOn, &ask.Note, &answeredAt); err != nil {
				return err
			}
			ask.SentAt, ask.AnsweredAt = parseTime(sentAt), parseTime(answeredAt)
			asks.add(caseID, ask)
			return nil
		})
	return asks, err
}

func (s *Store) MarkVisitAnswersSeen(ctx context.Context, visitID int64, input VisitAnswersSeenInput) error {
	until := formatTime(input.Until)
	if _, err := s.db.ExecContext(ctx, `UPDATE crew_visit_asks SET seen_at = ? WHERE crew_assignment_id = ? AND answered_at <= ? AND COALESCE(seen_at, '') < ?`, until, visitID, until, until); err != nil {
		return fmt.Errorf("mark visit answers seen: %w", err)
	}
	return nil
}

func (s *Store) askedVisit(ctx context.Context, askID int64) (VisitAsk, CrewAssignment, error) {
	var visitID int64
	if err := s.db.QueryRowContext(ctx, `SELECT crew_assignment_id FROM crew_visit_asks WHERE id = ?`, askID).Scan(&visitID); err != nil {
		return VisitAsk{}, CrewAssignment{}, notFoundIfNoRows(err)
	}
	var asks []VisitAsk
	var visit CrewAssignment
	if err := s.Together(ctx, readOf(&asks, visitID, s.visitAsks), readOf(&visit, visitID, s.CrewAssignmentAlone)); err != nil {
		return VisitAsk{}, CrewAssignment{}, err
	}
	index := slices.IndexFunc(asks, func(ask VisitAsk) bool { return ask.ID == askID })
	if index < 0 {
		return VisitAsk{}, CrewAssignment{}, ErrNotFound
	}
	return asks[index], visit, nil
}

func (ask VisitAsk) stateFor(visit CrewAssignment, today string) VisitAskState {
	switch {
	case visit.CalledOffAt != nil:
		return VisitAskOff
	case visit.CrewName == ask.CrewName:
		return VisitAskChosen
	case visit.CrewName != ask.question.replaces || visit.DoneAt != nil:
		return VisitAskFilled
	case ask.question != questionOf(visit):
		return VisitAskChanged
	case visit.EndsOn < today:
		return VisitAskOver
	default:
		return VisitAskOpen
	}
}

func (s *Store) VisitAskSheet(ctx context.Context, askID int64) (VisitAskSheet, error) {
	ask, visit, err := s.askedVisit(ctx, askID)
	if err != nil {
		return VisitAskSheet{}, err
	}
	sheet := VisitAskSheet{State: ask.stateFor(visit, s.today()), Trade: visit.Trade, CrewName: ask.CrewName, Location: domain.DistrictOf(visit.CaseAddress), CrewDates: ask.question.CrewDates,
		Answer: ask.Answer, AnswerStartsOn: ask.AnswerStartsOn, AnswerEndsOn: ask.AnswerEndsOn, Note: ask.Note, AnsweredAt: ask.AnsweredAt}
	return sheet, nil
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
	ask, visit, err := s.askedVisit(ctx, link.TargetID)
	if err != nil {
		return err
	}
	if ask.stateFor(visit, s.today()) != VisitAskOpen {
		return errVisitAskClosed
	}
	input, dates, err := s.normalizedVisitAnswer(ctx, visit, input)
	if err != nil {
		return err
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE crew_visit_asks q SET answer = ?, answer_starts_on = ?, answer_ends_on = ?, answer_note = ?,
		   answered_at = CASE WHEN q.answer = ? AND q.answer_starts_on = ? AND q.answer_note = ? THEN q.answered_at ELSE ? END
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
	Answer         VisitAskAnswer `json:"answer"`
	AnswerStartsOn string         `json:"answerStartsOn"`
}

const unseenStandInAnswers = `crew_visit_asks q JOIN ` + siteVisits + ` ka ON ka.id = q.crew_assignment_id
	WHERE q.case_id = cases.id AND q.answered_at > COALESCE(q.seen_at, '') AND ka.done_at IS NULL AND ka.crew_name = q.replaces`

var standInAnswersColumn = `(SELECT json_agg(json_build_object('assignmentId', ka.id, 'trade', ka.trade, 'crewName', q.crew_name, 'entersOn', ` + crewEntryDayOf("ka") + `, 'endsOn', ka.ends_on,
	'asked', json_build_object('startsOn', q.starts_on, 'endsOn', q.ends_on), 'answer', q.answer, 'answerStartsOn', q.answer_starts_on) ORDER BY q.answered_at, q.id) FROM ` + unseenStandInAnswers + `)`

func standInAnswersOf(scans []standInAnswerScan, today string) []StandInAnswer {
	answers := []StandInAnswer{}
	for _, scan := range scans {
		if dates := scan.dates(); dates == scan.Asked && dates.EndsOn >= today {
			answers = append(answers, StandInAnswer{AssignmentID: scan.AssignmentID, Trade: scan.Trade, CrewName: scan.CrewName, CrewDates: dates, Answer: scan.Answer, AnswerStartsOn: scan.AnswerStartsOn})
		}
	}
	return answers
}
