package store

import (
	"context"
	"fmt"
	"slices"
	"time"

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

type StandInRest struct {
	CrewDates
	Keeps *CrewDates `json:"keeps,omitempty"`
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
		   SELECT n.id, n.crew_name FROM crew_assignments n WHERE n.case_id = a.case_id AND n.continues_visit_id = a.id ORDER BY n.id DESC LIMIT 1) n ON TRUE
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

func needOf(visit CrewAssignment, reports visitReports, from, today string) (visitNeed, error) {
	rest, err := reports.restOf(visit, from, today)
	return visitNeed{visit: visit, reports: reports, rest: rest}, err
}

func (reports visitReports) restOf(visit CrewAssignment, from, today string) (*StandInRest, error) {
	if len(reports.kinds) == 0 || visit.DoneAt != nil || visit.CalledOffAt != nil || reports.handedTo != nil {
		return nil, nil
	}
	first := max(today, visit.StartsOn)
	if reports.lastWorked >= first {
		first = shiftDate(reports.lastWorked, 1)
	}
	open, ok := reports.calendar.FirstCrewWorkingDay(first, visit.EndsOn, false)
	if !ok {
		return nil, nil
	}
	rest := &StandInRest{CrewDates: CrewDates{StartsOn: open, EndsOn: visit.EndsOn}}
	rest.Keeps = reports.keptBefore(visit, open, today)
	if from == "" {
		return rest, nil
	}
	if _, err := time.Parse(time.DateOnly, from); err != nil || from < first {
		return rest, fmt.Errorf("%w: pick one of the days that are left", ErrInvalid)
	}
	start, ok := reports.calendar.FirstCrewWorkingDay(from, visit.EndsOn, false)
	if !ok {
		return rest, fmt.Errorf("%w: pick one of the days that are left", ErrInvalid)
	}
	rest.StartsOn, rest.Keeps = start, reports.keptBefore(visit, start, today)
	return rest, nil
}

func (reports visitReports) keptBefore(visit CrewAssignment, from, today string) *CrewDates {
	last := reports.lastWorked
	for day := visit.StartsOn; day < from && day <= today; day = shiftDate(day, 1) {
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
		if !item.Waived && len(item.PhotoIDs) == 0 {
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
		{`UPDATE crew_assignments SET continues_visit_id = ? WHERE id = ?`, []any{visit.ID, coming}},
		{`UPDATE crew_visit_asks SET crew_assignment_id = ? WHERE crew_assignment_id = ? AND replaces = ? AND ends_on = ?`, []any{coming, visit.ID, visit.CrewName, need.dates().EndsOn}},
	}); err != nil {
		return 0, fmt.Errorf("link handed over visit: %w", err)
	}
	if need.rest.Keeps == nil {
		err = callOffVisit(ctx, tx, visit.ID, now)
	} else {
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

func (s *Store) takeBackHandOver(ctx context.Context, tx *Tx, visitID, comingVisitID int64) error {
	before := `(SELECT CAST(handed_before AS jsonb) FROM crew_stand_ins WHERE crew_assignment_id = ?)`
	if err := tx.execTogether(ctx, []statement{
		{`UPDATE crew_assignments a SET ends_on = b.ends_on, confirmed_at = b.confirmed_at, confirmed_by = b.confirmed_by, known_starts_on = b.known_starts_on, known_ends_on = b.known_ends_on, known_confirmed = b.known_confirmed,
		   dates_changed_at = b.dates_changed_at, dates_seen_at = b.dates_seen_at, reschedule_requested_at = b.reschedule_requested_at, called_off_at = NULL, called_off_told_at = NULL, called_off_before = ''
		 FROM jsonb_populate_record(CAST(NULL AS crew_assignments), ` + before + ` -> 'visit') b WHERE a.id = ?`, []any{comingVisitID, visitID}},
		{`UPDATE crew_visit_asks SET crew_assignment_id = ? WHERE crew_assignment_id = ?`, []any{visitID, comingVisitID}},
	}); err != nil {
		return fmt.Errorf("take back handed over visit: %w", err)
	}
	return s.deleteCrewAssignment(ctx, tx, comingVisitID)
}

func recordHandOverTold(ctx context.Context, tx *Tx, comingVisitID int64, now string) error {
	const handed = ` FROM crew_stand_ins i JOIN crew_assignments n ON n.id = i.crew_assignment_id WHERE i.crew_assignment_id = ? AND i.handed_before <> '' AND `
	if err := tx.execTogether(ctx, []statement{
		{`UPDATE crew_assignments v SET called_off_told_at = ?` + handed + `v.id = n.continues_visit_id AND v.called_off_at IS NOT NULL`, []any{now, comingVisitID}},
		{`INSERT INTO crew_date_sends (crew_assignment_id, starts_on, ends_on, sent_at)
		  SELECT v.id, v.starts_on, v.ends_on, ? FROM crew_assignments v WHERE v.called_off_at IS NULL AND v.id IN (SELECT n.continues_visit_id` + handed + `TRUE) ON CONFLICT DO NOTHING`, []any{now, comingVisitID}},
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
	need, err := needOf(visit, reports, place.From, s.today())
	if err == nil && !need.open() {
		err = errVisitNeedsNobody
	}
	return need, err
}
