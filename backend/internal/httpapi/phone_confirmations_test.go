package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) phoneConfirm(visitID int64, confirmed bool, status int) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/phone-confirmation", visitID), store.PhoneConfirmationInput{Confirmed: confirmed}, status, nil)
}

func (tc *testClient) weekState(from string) store.CrewWeekVisit {
	tc.t.Helper()
	var week store.CrewWeek
	tc.do(http.MethodGet, "/api/crew-week?from="+from, nil, http.StatusOK, &week)
	if len(week.People) != 1 || len(week.People[0].Visits) != 1 {
		tc.t.Fatalf("week = %+v", week)
	}
	return week.People[0].Visits[0]
}

func (tc *testClient) entryText(caseID, visitID int64) string {
	tc.t.Helper()
	encoded, _ := json.Marshal(tc.caseScheduleEntry(caseID, visitID))
	return string(encoded)
}

func TestPhoneConfirmationCountsUntilTheDatesChange(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	input := store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", CrewPhone: "0911-222-333", StartsOn: "2026-12-14", EndsOn: "2026-12-16"}
	visitID := tc.newVisit(caseID, input)
	before := tc.entryText(caseID, visitID)
	if visit := tc.weekState("2026-12-14"); visit.State != store.CrewWeekUnsent {
		t.Fatalf("before = %+v", visit)
	}

	tc.phoneConfirm(visitID, true, http.StatusOK)
	tc.phoneConfirm(visitID, true, http.StatusOK)
	entry := tc.caseScheduleEntry(caseID, visitID)
	if entry.ConfirmedAt == nil || !entry.ByPhone {
		t.Fatalf("confirmed by phone = %+v", entry)
	}
	if visit := tc.weekState("2026-12-14"); visit.State != store.CrewWeekConfirmed || !visit.ByPhone {
		t.Fatalf("week = %+v", visit)
	}
	tc.phoneConfirm(visitID, false, http.StatusOK)
	if after := tc.entryText(caseID, visitID); after != before {
		t.Fatalf("undo left\n%s\nwant\n%s", after, before)
	}
	if visit := tc.weekState("2026-12-14"); visit.State != store.CrewWeekUnsent || visit.SentAt != nil {
		t.Fatalf("after undo = %+v", visit)
	}

	tc.phoneConfirm(visitID, true, http.StatusOK)
	input.StartsOn, input.EndsOn = "2026-12-15", "2026-12-17"
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", visitID), input, http.StatusOK, nil)
	entry = tc.caseScheduleEntry(caseID, visitID)
	if entry.ConfirmedAt != nil || entry.ByPhone || entry.DateChange == nil || entry.DateChange.StartsOn != "2026-12-14" {
		t.Fatalf("after moving = %+v", entry)
	}
	if visit := tc.weekState("2026-12-14"); visit.State != store.CrewWeekChanged || visit.Before == nil || visit.Before.StartsOn != "2026-12-14" {
		t.Fatalf("week after moving = %+v", visit)
	}
	if untold := tc.listedCases()[caseID].CrewDatesUntold; len(untold) != 1 || untold[0].KnownStartsOn != "2026-12-14" {
		t.Fatalf("untold = %+v", untold)
	}
	tc.phoneConfirm(visitID, true, http.StatusOK)
	if untold := tc.listedCases()[caseID].CrewDatesUntold; len(untold) != 0 {
		t.Fatalf("told by phone is still listed: %+v", untold)
	}
}

func TestCrewOwnAnswerComesBeforeThePhoneConfirmation(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	visitID := tc.newVisit(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-14", EndsOn: "2026-12-16"})
	link := tc.assignmentLink(visitID)
	tc.phoneConfirm(visitID, true, http.StatusOK)
	if crew := tc.anonymous().shareView(link).Crew; crew.ConfirmedAt != nil || !crew.ByPhone {
		t.Fatalf("the crew cannot confirm any more: %+v", crew)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+link+"/reschedule", store.CrewRescheduleInput{Name: "阿明", StartsOn: "2026-12-17", Reason: "撞期"}, http.StatusOK, nil)
	if entry := tc.caseScheduleEntry(caseID, visitID); entry.ConfirmedAt != nil || entry.Reschedule == nil {
		t.Fatalf("after asking for other dates = %+v", entry)
	}
	tc.phoneConfirm(visitID, true, http.StatusConflict)

	other := tc.newVisit(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-21"})
	tc.phoneConfirm(other, true, http.StatusOK)
	tc.anonymous().do(http.MethodPost, "/api/share/"+tc.assignmentLink(other)+"/confirm", map[string]any{"name": "阿明"}, http.StatusOK, nil)
	tc.phoneConfirm(other, false, http.StatusOK)
	if entry := tc.caseScheduleEntry(caseID, other); entry.ConfirmedAt == nil || entry.ByPhone || entry.ConfirmedBy != "阿明" {
		t.Fatalf("the confirmation of the crew itself is lost: %+v", entry)
	}
	var history store.CaseHistory
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/history", caseID), nil, http.StatusOK, &history)
	if !slices.ContainsFunc(history.Events, func(event store.CaseEvent) bool {
		return strings.Contains(event.What, "電話跟水電師傅確認進場日期 2026/12/21")
	}) {
		t.Fatalf("history = %+v", history.Events)
	}
}

func (f standInFixture) onDays(action, from, to string, body any, status int) store.StandIn {
	f.tc.t.Helper()
	var view store.StandIn
	method := http.MethodPost
	if action == "" {
		method = http.MethodGet
	}
	f.tc.do(method, fmt.Sprintf("/api/schedule/%d/stand-in%s?from=%s&to=%s", f.visitID, action, from, to), body, status, &view)
	return view
}

func newLongVisit(t *testing.T) standInFixture {
	t.Helper()
	f := newStandInFixture(t)
	f.visitID = f.tc.newVisit(f.caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿德", CrewPhone: "0911000000", StartsOn: "2026-12-14", EndsOn: "2026-12-18", AgreedPay: agreedPay(30000), PhotoList: []string{"配管"}})
	f.previousLink = f.tc.assignmentLink(f.visitID)
	f.tc.anonymous().shareView(f.previousLink)
	f.tc.phoneConfirm(f.visitID, true, http.StatusOK)
	return f
}

func TestStandInForOneSickDayLeavesTheOtherDaysWithTheFirstCrew(t *testing.T) {
	t.Parallel()
	f := newLongVisit(t)
	before := f.entry()
	days := f.view().Days
	if !slices.Equal(days, []string{"2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"}) {
		t.Fatalf("days = %v", days)
	}
	picked := f.onDays("", "2026-12-16", "2026-12-16", nil, http.StatusOK)
	if picked.Rest == nil || !picked.Rest.Covers || picked.Rest.StartsOn != "2026-12-16" || picked.Rest.EndsOn != "2026-12-16" {
		t.Fatalf("rest = %+v", picked.Rest)
	}
	for _, wrong := range [][2]string{{"2026-12-16", "2026-12-15"}, {"2026-12-01", "2026-12-15"}, {"2026-12-16", "2026-12-25"}} {
		f.onDays("/choose", wrong[0], wrong[1], store.StandInChoiceInput{ContactID: f.first.ID}, http.StatusBadRequest)
	}
	asked := f.onDays("/asks", "2026-12-16", "2026-12-16", store.VisitAsksInput{CrewContactIDs: []int64{f.first.ID}}, http.StatusOK)
	ask := f.candidate(asked, f.first).Ask
	f.answer(*ask, store.VisitAnswerInput{Answer: store.VisitAskYes}, http.StatusOK)
	if answers := f.tc.listedCases()[f.caseID].StandInAnswers; len(answers) != 1 || answers[0].StartsOn != "2026-12-16" {
		t.Fatalf("home = %+v", answers)
	}
	if reopened := f.view(); reopened.Rest == nil || reopened.Rest.StartsOn != "2026-12-16" || f.candidate(reopened, f.first).Ask == nil {
		t.Fatalf("the answered days are not shown: %+v", reopened.Rest)
	}

	chosen := f.act("choose", store.StandInChoiceInput{AskID: ask.ID}, http.StatusOK)
	next := f.at(chosen.Visit.ID)
	if next.visitID == f.visitID || chosen.Visit.StartsOn != "2026-12-16" || chosen.Visit.EndsOn != "2026-12-16" || chosen.Visit.AgreedPay != nil || len(chosen.Visit.PhotoItems) != 0 || !chosen.Found.Before.Covers || !chosen.Found.CanUndo {
		t.Fatalf("stand-in = %+v, found %+v", chosen.Visit, chosen.Found)
	}
	first := f.tc.caseScheduleEntry(f.caseID, f.visitID)
	if first.StartsOn != "2026-12-14" || first.EndsOn != "2026-12-18" || !first.ByPhone || *first.AgreedPay != 30000 || len(first.CoveredDays) != 1 || first.CoveredDays[0].Date != "2026-12-16" || !slices.Contains(first.OffDays, first.CoveredDays[0]) {
		t.Fatalf("first crew = %+v", first)
	}
	if calendar := f.tc.anonymous().shareView(f.previousLink).Crew.WorkCalendar; !slices.Contains(calendar.OffDates, first.CoveredDays[0]) {
		t.Fatalf("the first crew does not see the covered day: %+v", calendar)
	}
	if left := f.view().Days; slices.Contains(left, "2026-12-16") || len(left) != 4 {
		t.Fatalf("a covered day can be given away twice: %v", left)
	}
	next.act("undo", nil, http.StatusOK)
	if after := f.entry(); after != before {
		t.Fatalf("undo left\n%s\nwant\n%s", after, before)
	}
}

func TestStandInFromALaterDayOfAVisitNobodyReportedOn(t *testing.T) {
	t.Parallel()
	f := newLongVisit(t)
	before := f.entry()
	chosen := f.onDays("/choose", "2026-12-17", "2026-12-18", store.StandInChoiceInput{ContactID: f.first.ID}, http.StatusOK)
	if chosen.Visit.StartsOn != "2026-12-17" || chosen.Visit.EndsOn != "2026-12-18" || chosen.Found.Before.Covers || chosen.Found.Before.Keeps == nil || chosen.Found.Before.Keeps.EndsOn != "2026-12-16" {
		t.Fatalf("stand-in = %+v, found %+v", chosen.Visit, chosen.Found)
	}
	if first := f.tc.caseScheduleEntry(f.caseID, f.visitID); first.EndsOn != "2026-12-16" || first.CrewName != "阿德" {
		t.Fatalf("first crew = %+v", first)
	}
	f.at(chosen.Visit.ID).act("undo", nil, http.StatusOK)
	if after := f.entry(); after != before {
		t.Fatalf("undo left\n%s\nwant\n%s", after, before)
	}
	whole := f.onDays("/choose", "2026-12-14", "2026-12-18", store.StandInChoiceInput{ContactID: f.first.ID}, http.StatusOK)
	if whole.Visit.ID != f.visitID || whole.Visit.CrewName != "阿明" {
		t.Fatalf("whole visit = %+v", whole.Visit)
	}
}

func TestQuestionAboutTheWholeVisitEndsWhenItsDatesChange(t *testing.T) {
	t.Parallel()
	f := newLongVisit(t)
	asks := f.ask(f.first)
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", f.visitID), store.CrewAssignmentInput{Trade: "水電", CrewName: "阿德", StartsOn: "2026-12-11", EndsOn: "2026-12-18"}, http.StatusOK, nil)
	if state := f.stateOf(asks[0]); state != store.VisitAskChanged {
		t.Fatalf("state = %s", state)
	}
}

func TestStandInConfirmedByPhoneIsNotCalledNotified(t *testing.T) {
	t.Parallel()
	f := newLongVisit(t)
	f.act("choose", store.StandInChoiceInput{ContactID: f.first.ID}, http.StatusOK)
	f.tc.phoneConfirm(f.visitID, true, http.StatusOK)
	if found := f.view().Found; found.Notified || found.CanUndo {
		t.Fatalf("after confirming = %+v", found)
	}
	f.tc.phoneConfirm(f.visitID, false, http.StatusOK)
	if !f.view().Found.CanUndo {
		t.Fatal("taking the confirmation back does not bring the undo back")
	}
}

func TestCoveringTheSickDayAnswersTheRequestAndUndoBringsItBack(t *testing.T) {
	t.Parallel()
	f := newLongVisit(t)
	f.tc.anonymous().do(http.MethodPost, "/api/share/"+f.previousLink+"/reschedule", store.CrewRescheduleInput{Name: "阿德", StartsOn: "2026-12-15", Reason: "週一看醫生"}, http.StatusOK, nil)
	before := f.entry()
	chosen := f.onDays("/choose", "2026-12-14", "2026-12-14", store.StandInChoiceInput{ContactID: f.first.ID}, http.StatusOK)
	first := f.tc.caseScheduleEntry(f.caseID, f.visitID)
	if first.Reschedule != nil || first.StartsOn != "2026-12-15" || first.EndsOn != "2026-12-18" {
		t.Fatalf("first crew = %+v", first)
	}
	f.at(chosen.Visit.ID).act("undo", nil, http.StatusOK)
	if after := f.entry(); after != before {
		t.Fatalf("undo left\n%s\nwant\n%s", after, before)
	}
	again := f.at(f.onDays("/choose", "2026-12-14", "2026-12-14", store.StandInChoiceInput{ContactID: f.first.ID}, http.StatusOK).Visit.ID)
	again.act("told", store.StandInToldInput{Before: true}, http.StatusOK)
	var week store.CrewWeek
	f.tc.do(http.MethodGet, "/api/crew-week?from=2026-12-14", nil, http.StatusOK, &week)
	index := slices.IndexFunc(week.People, func(person store.CrewWeekPerson) bool { return person.Name == "阿德" })
	if index < 0 || week.People[index].State != store.CrewWeekSent {
		t.Fatalf("the first crew was told, week = %+v", week.People)
	}
}
