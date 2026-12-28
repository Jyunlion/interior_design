package store

import (
	"cmp"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewReport string

const (
	CrewReportDone    CrewReport = "done"
	CrewReportLabor   CrewReport = "labor"
	CrewReportClaim   CrewReport = "claim"
	CrewReportRequest CrewReport = "request"
	CrewReportIssue   CrewReport = "issue"
)

var errDayNotLeft = fmt.Errorf("%w: pick one of the days that are left", ErrInvalid)

type StandInRest struct {
	CrewDates
	Keeps  *CrewDates `json:"keeps,omitempty"`
	Covers bool       `json:"covers,omitempty"`
}

type HandedTo struct {
	VisitID  int64  `json:"visitId"`
	CrewName string `json:"crewName"`
}

type visitReports struct {
	kinds      []CrewReport
	lastWorked string
	handedTo   *HandedTo
	calendar   domain.WorkCalendar
}

type visitNeed struct {
	visit   CrewAssignment
	reports visitReports
	rest    *StandInRest
}

func (s *Store) visitReports(ctx context.Context, visitID int64) (visitReports, error) {
	var reports visitReports
	var crewName, entry string
	var done, claimed, requested, raised bool
	var next HandedTo
	err := s.db.QueryRowContext(ctx,
		`SELECT a.crew_name, a.done_at IS NOT NULL, COALESCE((SELECT MAX(d.work_on) FROM crew_labor_days d WHERE d.crew_assignment_id = a.id), ''),
		   EXISTS (SELECT 1 FROM crew_claims k WHERE k.crew_assignment_id = a.id), EXISTS (SELECT 1 FROM crew_requests r WHERE r.crew_assignment_id = a.id),
		   EXISTS (SELECT 1 FROM crew_issues i WHERE i.crew_assignment_id = a.id), CAST(`+crewEntryDayOf("a")+` AS TEXT), COALESCE(n.id, 0), COALESCE(n.crew_name, '')
		 FROM crew_assignments a LEFT JOIN LATERAL (
		   SELECT n.id, n.crew_name FROM crew_assignments n WHERE n.case_id = a.case_id AND n.continues_visit_id = a.id AND NOT n.covers_days ORDER BY n.id DESC LIMIT 1) n ON TRUE
		 WHERE a.id = ?`, visitID).Scan(&crewName, &done, &reports.lastWorked, &claimed, &requested, &raised, &entry, &next.VisitID, &next.CrewName)
	if err != nil {
		return reports, notFoundIfNoRows(err)
	}
	scan, err := decodeCrewEntry([]byte(entry))
	if err != nil {
		return reports, err
	}
	reports.calendar = scan.calendar().ForCrew(scan.SundayWork)
	if next.VisitID != 0 {
		reports.handedTo = &next
	}
	for _, report := range []struct {
		made bool
		kind CrewReport
	}{{done, CrewReportDone}, {reports.lastWorked != "", CrewReportLabor}, {claimed, CrewReportClaim}, {requested, CrewReportRequest}, {raised, CrewReportIssue}} {
		if report.made && crewName != "" {
			reports.kinds = append(reports.kinds, report.kind)
		}
	}
	return reports, nil
}

func needOf(visit CrewAssignment, reports visitReports, picked CrewDates, today string) (visitNeed, error) {
	rest, err := reports.restOf(visit, picked, today)
	return visitNeed{visit: visit, reports: reports, rest: rest}, err
}

func (reports visitReports) daysLeft(visit CrewAssignment, today string) []string {
	handedOn := reports.handedTo != nil && visit.EndsOn <= today
	if visit.CrewName == "" || visit.DoneAt != nil || visit.CalledOffAt != nil || handedOn {
		return nil
	}
	first := max(today, visit.StartsOn)
	if reports.lastWorked >= first {
		first = shiftDate(reports.lastWorked, 1)
	}
	var days []string
	for day := first; day <= visit.EndsOn; day = shiftDate(day, 1) {
		if reports.calendar.OffReason(day) == "" {
			days = append(days, day)
		}
	}
	return days
}

func (reports visitReports) restOf(visit CrewAssignment, picked CrewDates, today string) (*StandInRest, error) {
	reported := len(reports.kinds) > 0
	whole := cmp.Or(picked.StartsOn, visit.StartsOn) == visit.StartsOn && cmp.Or(picked.EndsOn, visit.EndsOn) == visit.EndsOn
	if !reported && whole {
		return nil, nil
	}
	days := reports.daysLeft(visit, today)
	if len(days) == 0 && reported {
		return nil, nil
	}
	left := slices.Clone(days)
	if picked.StartsOn != "" {
		left = slices.DeleteFunc(left, func(day string) bool { return day < picked.StartsOn })
	}
	if picked.EndsOn != "" {
		left = slices.DeleteFunc(left, func(day string) bool { return day > picked.EndsOn })
	}
	inside := picked.StartsOn == "" || validDate(picked.StartsOn) == nil && len(days) > 0 && picked.StartsOn >= max(today, visit.StartsOn) && picked.StartsOn > reports.lastWorked
	inside = inside && (picked.EndsOn == "" || validDate(picked.EndsOn) == nil && picked.EndsOn <= visit.EndsOn)
	if len(left) == 0 || !inside {
		if len(days) == 0 {
			return nil, errDayNotLeft
		}
		return &StandInRest{CrewDates: CrewDates{StartsOn: days[0], EndsOn: visit.EndsOn}, Keeps: reports.keptBefore(visit, days[0])}, errDayNotLeft
	}
	if !reported && len(left) == len(days) && left[0] == visit.StartsOn {
		return nil, nil
	}
	if last := left[len(left)-1]; last < days[len(days)-1] {
		return &StandInRest{CrewDates: CrewDates{StartsOn: left[0], EndsOn: last}, Covers: true}, nil
	}
	return &StandInRest{CrewDates: CrewDates{StartsOn: left[0], EndsOn: visit.EndsOn}, Keeps: reports.keptBefore(visit, left[0])}, nil
}

func (reports visitReports) keptBefore(visit CrewAssignment, from string) *CrewDates {
	last := reports.lastWorked
	for day := visit.StartsOn; day < from; day = shiftDate(day, 1) {
		if reports.calendar.OffReason(day) == "" {
			last = max(last, day)
		}
	}
	if last == "" {
		return nil
	}
	return &CrewDates{StartsOn: visit.StartsOn, EndsOn: last}
}

func (need visitNeed) dates() CrewDates {
	if need.rest != nil {
		return need.rest.CrewDates
	}
	return questionOf(need.visit).CrewDates
}

func (need visitNeed) someDays() bool {
	return need.rest != nil && (need.rest.Covers || len(need.reports.kinds) == 0)
}

func (ask VisitAsk) picks(reports visitReports) CrewDates {
	switch {
	case ask.someDays:
		return ask.question.CrewDates
	case len(reports.kinds) > 0:
		return CrewDates{StartsOn: ask.question.StartsOn}
	default:
		return CrewDates{}
	}
}

func (need visitNeed) question() visitQuestion {
	return visitQuestion{visitID: need.visit.ID, replaces: need.visit.CrewName, CrewDates: need.dates()}
}

func (need visitNeed) open() bool {
	return need.visit.DoneAt == nil && need.visit.CalledOffAt == nil && (len(need.reports.kinds) == 0 || need.rest != nil)
}

func (need visitNeed) worksWith(dates CrewDates, other CrewBookVisit) bool {
	for day := max(dates.StartsOn, other.StartsOn); day <= min(dates.EndsOn, other.EndsOn); day = shiftDate(day, 1) {
		if need.reports.calendar.OffReason(day) == "" && other.calendar.OffReason(day) == "" {
			return true
		}
	}
	return false
}

func (s *Store) handOver(ctx context.Context, tx *Tx, need visitNeed, ask VisitAsk) (int64, error) {
	visit, now := need.visit, s.timestamp()
	input, err := visit.handedTo(ctx, tx, ask)
	if err != nil {
		return 0, err
	}
	input.AgreedPay, input.DayRate, input.Standards = nil, nil, visit.Standards
	for _, item := range visit.PhotoItems {
		if !need.rest.Covers && !item.Waived && len(item.PhotoIDs) == 0 {
			input.PhotoList = append(input.PhotoList, item.Name)
		}
	}
	ids, err := s.insertCrewAssignments(ctx, tx, visit.CaseID, []CrewAssignmentInput{input}, "", now)
	if err != nil {
		return 0, err
	}
	coming := ids[0]
	if err := rememberBeforeStandIn(ctx, tx, visit, coming, ask.ID, now); err != nil {
		return 0, err
	}
	if err := tx.execTogether(ctx, []statement{
		{`UPDATE crew_assignments SET continues_visit_id = ?, covers_days = ? WHERE id = ?`, []any{visit.ID, need.rest.Covers, coming}},
		{`UPDATE crew_visit_asks SET crew_assignment_id = ? WHERE crew_assignment_id = ? AND replaces = ? AND starts_on <= ? AND ends_on >= ?`, []any{coming, visit.ID, visit.CrewName, need.dates().EndsOn, need.dates().StartsOn}},
	}); err != nil {
		return 0, fmt.Errorf("link handed over visit: %w", err)
	}
	switch {
	case need.rest.Covers:
		_, err = tx.ExecContext(ctx, `UPDATE crew_assignments SET reschedule_requested_at = NULL WHERE id = ?`, visit.ID)
	case need.rest.Keeps == nil:
		err = callOffVisit(ctx, tx, visit.ID, now)
	default:
		err = endVisitOn(ctx, tx, visit, need.rest.Keeps.EndsOn, now)
	}
	if err != nil {
		return 0, err
	}
	return coming, touchCase(ctx, tx, visit.CaseID, now)
}

func endVisitOn(ctx context.Context, tx *Tx, visit CrewAssignment, endsOn, now string) error {
	if err := moveCrewDates(ctx, tx, visit.ID, CrewDates{StartsOn: visit.plannedStartsOn, EndsOn: endsOn}, now); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE crew_assignments SET ends_on = ?, reschedule_requested_at = NULL WHERE id = ?`, endsOn, visit.ID); err != nil {
		return fmt.Errorf("end handed over visit: %w", err)
	}
	return nil
}

func (s *Store) takeBackHandOver(ctx context.Context, tx *Tx, visitID, comingVisitID int64, covers bool) error {
	before := `(SELECT CAST(handed_before AS jsonb) FROM crew_stand_ins WHERE crew_assignment_id = ?)`
	putBack := statement{`UPDATE crew_assignments a SET ends_on = b.ends_on, confirmed_at = b.confirmed_at, confirmed_by = b.confirmed_by, known_starts_on = b.known_starts_on, known_ends_on = b.known_ends_on, known_confirmed = b.known_confirmed,
		   dates_changed_at = b.dates_changed_at, dates_seen_at = b.dates_seen_at, reschedule_requested_at = b.reschedule_requested_at, called_off_at = NULL, called_off_told_at = NULL, called_off_before = ''
		 FROM jsonb_populate_record(CAST(NULL AS crew_assignments), ` + before + ` -> 'visit') b WHERE a.id = ?`, []any{comingVisitID, visitID}}
	if covers {
		putBack.query = `UPDATE crew_assignments a SET reschedule_requested_at = COALESCE(a.reschedule_requested_at, b.reschedule_requested_at)
		 FROM jsonb_populate_record(CAST(NULL AS crew_assignments), ` + before + ` -> 'visit') b WHERE a.id = ?`
	}
	if err := tx.execTogether(ctx, []statement{
		putBack,
		{`UPDATE crew_visit_asks SET crew_assignment_id = ? WHERE crew_assignment_id = ?`, []any{visitID, comingVisitID}},
	}); err != nil {
		return fmt.Errorf("take back handed over visit: %w", err)
	}
	return s.deleteCrewAssignment(ctx, tx, comingVisitID)
}

func recordHandOverTold(ctx context.Context, tx *Tx, comingVisitID int64, now string) error {
	var startsOn string
	err := tx.QueryRowContext(ctx, `SELECT CAST(`+crewEntryDayOf("v")+` AS TEXT) FROM crew_assignments v JOIN crew_assignments n ON n.continues_visit_id = v.id WHERE n.id = ?`, comingVisitID).Scan(scanEntryDay(&startsOn))
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read handed over visit: %w", err)
	}
	const handed = ` FROM crew_stand_ins i JOIN crew_assignments n ON n.id = i.crew_assignment_id WHERE i.crew_assignment_id = ? AND i.handed_before <> '' AND `
	if err := tx.execTogether(ctx, []statement{
		{`UPDATE crew_assignments v SET called_off_told_at = ?` + handed + `v.id = n.continues_visit_id AND v.called_off_at IS NOT NULL`, []any{now, comingVisitID}},
		{`INSERT INTO crew_date_sends (crew_assignment_id, starts_on, ends_on, sent_at)
		  SELECT v.id, ?, v.ends_on, ? FROM crew_assignments v WHERE v.called_off_at IS NULL AND v.id IN (SELECT n.continues_visit_id` + handed + `TRUE) ON CONFLICT DO NOTHING`, []any{startsOn, now, comingVisitID}},
	}); err != nil {
		return fmt.Errorf("record handed over crew told: %w", err)
	}
	return nil
}

func (s *Store) MarkPhoneAnswer(ctx context.Context, place StandInPlace, input StandInPhoneInput) error {
	if !slices.Contains([]VisitAskAnswer{VisitAskYes, VisitAskNo, ""}, input.Answer) {
		return fmt.Errorf("%w: unknown visit answer", ErrInvalid)
	}
	need, err := s.openNeed(ctx, place)
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		ask, err := visitAskOf(ctx, tx, need, input.ContactID, now)
		if err != nil {
			return err
		}
		query, args := `UPDATE crew_visit_asks SET answer = ?, by_phone = TRUE, answered_at = ?, seen_at = ?, answer_starts_on = '', answer_ends_on = '', answer_note = '' WHERE id = ?`, []any{input.Answer, now, now, ask.ID}
		if input.Answer == "" {
			query, args = `UPDATE crew_visit_asks SET answer = '', by_phone = FALSE, answered_at = NULL, seen_at = NULL WHERE id = ? AND by_phone`, []any{ask.ID}
		}
		if _, err := tx.ExecContext(ctx, query, args...); err != nil {
			return fmt.Errorf("mark phone answer: %w", err)
		}
		return nil
	})
}

func (s *Store) openNeed(ctx context.Context, place StandInPlace) (visitNeed, error) {
	var visit CrewAssignment
	var reports visitReports
	if err := s.Together(ctx, readOf(&visit, place.VisitID, s.CrewAssignmentAlone), readOf(&reports, place.VisitID, s.visitReports)); err != nil {
		return visitNeed{}, err
	}
	need, err := needOf(visit, reports, place.CrewDates, s.today())
	if err == nil && !need.open() {
		err = errVisitNeedsNobody
	}
	return need, err
}
