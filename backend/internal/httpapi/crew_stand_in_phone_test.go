package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (f standInFixture) candidate(view store.StandIn, contact store.CrewContact) store.StandInCandidate {
	f.tc.t.Helper()
	index := slices.IndexFunc(view.Candidates, func(candidate store.StandInCandidate) bool { return candidate.ContactID == contact.ID })
	if index < 0 {
		f.tc.t.Fatalf("%s is not on the list: %+v", contact.Name, view.Candidates)
	}
	return view.Candidates[index]
}

func (f standInFixture) at(visitID int64) standInFixture {
	f.visitID = visitID
	return f
}

func (f standInFixture) claim(amount int64) {
	f.tc.t.Helper()
	f.tc.anonymous().do(http.MethodPost, "/api/share/"+f.previousLink+"/crew-claims", store.CrewClaimInput{Name: "阿德", Amount: amount, Description: "訂金"}, http.StatusCreated, nil)
}

func (f standInFixture) worked(day string) {
	f.tc.t.Helper()
	f.tc.anonymous().do(http.MethodPost, "/api/share/"+f.previousLink+"/labor-days", store.CrewLaborReportInput{Name: "阿德", WorkOn: day, Workers: 1}, http.StatusOK, nil)
}

func (f standInFixture) entry() string {
	f.tc.t.Helper()
	encoded, _ := json.Marshal(f.tc.caseScheduleEntry(f.caseID, f.visitID))
	return string(encoded)
}

func TestCrewAgreedByPhoneIsChosenWithoutALineQuestion(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	view := f.act("choose", store.StandInChoiceInput{ContactID: f.first.ID}, http.StatusOK)
	if view.Visit.CrewName != "阿明" || view.Found == nil || !view.Found.CanUndo || view.Found.Before.Name != "阿德" {
		t.Fatalf("chosen by phone = %+v, found %+v", view.Visit, view.Found)
	}
	undone := f.act("undo", nil, http.StatusOK)
	if ask := f.candidate(undone, f.first).Ask; undone.Visit.CrewName != "阿德" || ask != nil && ask.Answer != "" {
		t.Fatalf("undo left %s with %+v", undone.Visit.CrewName, ask)
	}
	f.act("choose", store.StandInChoiceInput{}, http.StatusBadRequest)
	f.act("choose", store.StandInChoiceInput{ContactID: 999999}, http.StatusNotFound)
}

func TestPhoneAnswerIsMarkedAndTakenBackWithoutRemindingTheDesigner(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	marked := f.candidate(f.act("phone", store.StandInPhoneInput{ContactID: f.first.ID, Answer: store.VisitAskYes}, http.StatusOK), f.first).Ask
	if marked == nil || marked.Answer != store.VisitAskYes || !marked.ByPhone || marked.AnsweredAt == nil || marked.SentAt != nil {
		t.Fatalf("marked = %+v", marked)
	}
	var activities []store.Activity
	f.tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	if len(f.tc.listedCases()[f.caseID].StandInAnswers) != 0 || slices.ContainsFunc(activities, func(activity store.Activity) bool { return activity.Kind == store.ActivityVisitAnswered }) {
		t.Fatal("what the designer wrote down comes back as a reply")
	}
	f.act("phone", store.StandInPhoneInput{ContactID: f.first.ID, Answer: store.VisitAskOtherDates}, http.StatusBadRequest)
	cleared := f.candidate(f.act("phone", store.StandInPhoneInput{ContactID: f.first.ID}, http.StatusOK), f.first).Ask
	if cleared.Answer != "" || cleared.ByPhone || cleared.AnsweredAt != nil {
		t.Fatalf("cleared = %+v", cleared)
	}
	f.act("phone", store.StandInPhoneInput{ContactID: f.first.ID, Answer: store.VisitAskYes}, http.StatusOK)
	asks := f.ask(f.first)
	if sheet := f.tc.anonymous().shareView(asks[0].ShareToken).CrewAsk; sheet.Answer != "" || sheet.State != store.VisitAskOpen {
		t.Fatalf("the crew sees an answer they never gave: %+v", sheet)
	}
	f.answer(asks[0], store.VisitAnswerInput{Answer: store.VisitAskYes}, http.StatusOK)
	if len(f.tc.listedCases()[f.caseID].StandInAnswers) != 1 {
		t.Fatal("the answer of the crew itself is not shown on home")
	}
}

func TestSwitchingBeforeAnybodyHeardKeepsTheFirstCrewToTell(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	before := f.entry()
	asks := f.ask(f.first, f.second)
	f.answer(asks[1], store.VisitAnswerInput{Answer: store.VisitAskYes}, http.StatusOK)
	found := f.act("choose", store.StandInChoiceInput{ContactID: f.first.ID}, http.StatusOK).Found
	if len(found.Others) != 1 || found.Others[0].Answer != store.VisitAskYes {
		t.Fatalf("others = %+v", found.Others)
	}
	view := f.act("choose", store.StandInChoiceInput{AskID: asks[1].ID}, http.StatusOK)
	if view.Visit.CrewName != "阿土" || view.Found.Before.Name != "阿德" || !view.Found.CanUndo || len(view.Found.Others) != 1 || view.Found.Others[0].CrewName != "阿明" {
		t.Fatalf("after switching = %+v, found %+v", view.Visit, view.Found)
	}
	f.act("undo", nil, http.StatusOK)
	if after := f.entry(); after != before {
		t.Fatalf("undo left\n%s\nwant\n%s", after, before)
	}
}

func TestLateAnswerIsShownNextToTheChosenCrew(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	f.act("choose", store.StandInChoiceInput{ContactID: f.first.ID}, http.StatusOK)
	f.tc.anonymous().shareView(f.tc.assignmentLink(f.visitID))
	asks := f.ask(f.second)
	f.answer(asks[0], store.VisitAnswerInput{Answer: store.VisitAskOtherDates, StartsOn: "2026-12-14"}, http.StatusOK)
	if len(f.tc.listedCases()[f.caseID].StandInAnswers) != 1 {
		t.Fatal("home misses the late answer")
	}
	found := f.view().Found
	if found == nil || len(found.Others) != 1 || found.Others[0].ID != asks[0].ID || found.Others[0].Answer != store.VisitAskOtherDates {
		t.Fatalf("found = %+v", found)
	}
	view := f.act("choose", store.StandInChoiceInput{AskID: asks[0].ID}, http.StatusOK)
	if view.Visit.CrewName != "阿土" || view.Visit.StartsOn != "2026-12-14" || view.Found.Before.Name != "阿明" || !view.Found.Before.Told {
		t.Fatalf("after switching = %+v, found %+v", view.Visit, view.Found)
	}
}

func TestBusyFollowsTheWorkingDaysOfTheBoard(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	other := f.tc.newCase("林宅")
	f.tc.newVisit(other, store.CrewAssignmentInput{Trade: "水電", CrewName: f.first.Name, StartsOn: "2026-12-12", EndsOn: "2026-12-13"})
	f.visitID = f.tc.newVisit(f.caseID, store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-13", EndsOn: "2026-12-14"})
	if busy := f.candidate(f.view(), f.first).Busy; len(busy) != 0 {
		t.Fatalf("a shared Sunday nobody works on counts as busy: %+v", busy)
	}
	f.tc.newVisit(other, store.CrewAssignmentInput{Trade: "水電", CrewName: f.second.Name, StartsOn: "2026-12-16"})
	asks := f.ask(f.second)
	f.answer(asks[0], store.VisitAnswerInput{Answer: store.VisitAskOtherDates, StartsOn: "2026-12-16"}, http.StatusOK)
	if busy := f.candidate(f.view(), f.second).Busy; len(busy) != 1 || busy[0].CaseName != "林宅" {
		t.Fatalf("the dates the crew offered are not checked: %+v", busy)
	}
}

func TestVisitNotStartedWithAClaimIsHandedOverWhole(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	f.claim(8000)
	view := f.view()
	if !view.Blocked || view.Rest == nil || view.Rest.StartsOn != "2026-12-09" || view.Rest.EndsOn != "2026-12-10" || view.Rest.Keeps != nil || !slices.Equal(view.Reported, []store.CrewReport{store.CrewReportClaim}) {
		t.Fatalf("rest = %+v, reported %v", view.Rest, view.Reported)
	}
	asks := f.ask(f.first, f.second)
	f.answer(asks[0], store.VisitAnswerInput{Answer: store.VisitAskYes}, http.StatusOK)
	chosen := f.act("choose", store.StandInChoiceInput{AskID: asks[0].ID}, http.StatusOK)
	next := f.at(chosen.Visit.ID)
	if next.visitID == f.visitID || chosen.Visit.CrewName != "阿明" || chosen.Visit.StartsOn != "2026-12-09" || chosen.Visit.EndsOn != "2026-12-10" || chosen.Visit.Trade != "水電" || chosen.Visit.AgreedPay != nil || chosen.Visit.ClaimedPay != 0 {
		t.Fatalf("new visit = %+v", chosen.Visit)
	}
	found := chosen.Found
	if found == nil || !found.CanUndo || found.Before.Name != "阿德" || !found.Before.Told || found.Before.VisitID != f.visitID || len(found.Others) != 1 {
		t.Fatalf("found = %+v", found)
	}
	if states := []store.VisitAskState{f.stateOf(asks[0]), f.stateOf(asks[1])}; !slices.Equal(states, []store.VisitAskState{store.VisitAskChosen, store.VisitAskFilled}) {
		t.Fatalf("asked crews see %v", states)
	}
	old := f.view()
	if old.Visit.CalledOffAt == nil || old.Visit.CrewName != "阿德" || old.Visit.ClaimedPay != 8000 || old.Rest != nil || old.HandedTo == nil || old.HandedTo.VisitID != next.visitID || old.HandedTo.CrewName != "阿明" {
		t.Fatalf("old visit = %+v, handed to %+v", old.Visit, old.HandedTo)
	}
	var leftovers store.LeftoverVisits
	next.act("told", store.StandInToldInput{Before: true}, http.StatusOK)
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/leftover-visits", f.caseID), nil, http.StatusOK, &leftovers)
	if len(leftovers.CalledOff) != 1 || leftovers.CalledOff[0].ToldOffAt == nil || leftovers.CalledOff[0].ClaimedPay != 8000 {
		t.Fatalf("leftovers = %+v", leftovers)
	}
	next.act("undo", nil, http.StatusConflict)

	g := newStandInFixture(t)
	g.claim(8000)
	before := g.entry()
	again := g.at(g.act("choose", store.StandInChoiceInput{ContactID: g.first.ID}, http.StatusOK).Visit.ID)
	if undone := again.act("undo", nil, http.StatusOK); undone.Visit.ID != g.visitID || undone.Rest == nil {
		t.Fatalf("undo returned %+v", undone.Visit)
	}
	if after := g.entry(); after != before {
		t.Fatalf("undo left\n%s\nwant\n%s", after, before)
	}
	g.tc.do(http.MethodGet, fmt.Sprintf("/api/schedule/%d/stand-in", again.visitID), nil, http.StatusNotFound, nil)
	g.tc.anonymous().shareView(g.previousLink)
}

func TestStartedVisitKeepsTheFinishedDaysWithTheFirstCrew(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	f.visitID = f.tc.newVisit(f.caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿德", CrewPhone: "0911000000", StartsOn: "2026-12-07", EndsOn: "2026-12-11", DayRate: agreedPay(3000), Note: "鑰匙在管理室", PhotoList: []string{"配管"}})
	f.previousLink = f.tc.assignmentLink(f.visitID)
	*f.tc.clock = time.Date(2026, 12, 8, 2, 0, 0, 0, time.UTC)
	f.worked("2026-12-07")
	f.worked("2026-12-08")
	f.claim(20000)
	before := f.entry()
	rest := f.view().Rest
	if rest == nil || rest.StartsOn != "2026-12-09" || rest.EndsOn != "2026-12-11" || rest.Keeps == nil || rest.Keeps.StartsOn != "2026-12-07" || rest.Keeps.EndsOn != "2026-12-08" {
		t.Fatalf("rest = %+v", rest)
	}
	path := fmt.Sprintf("/api/schedule/%d/stand-in/choose", f.visitID)
	for _, from := range []string{"2026-12-07", "2026-12-12", "soon"} {
		f.tc.do(http.MethodPost, path+"?from="+from, store.StandInChoiceInput{ContactID: f.first.ID}, http.StatusBadRequest, nil)
	}
	var chosen store.StandIn
	f.tc.do(http.MethodPost, path+"?from=2026-12-10", store.StandInChoiceInput{ContactID: f.first.ID}, http.StatusOK, &chosen)
	if chosen.Visit.StartsOn != "2026-12-10" || chosen.Visit.EndsOn != "2026-12-11" || chosen.Visit.Note != "鑰匙在管理室" || len(chosen.Visit.PhotoItems) != 1 || chosen.Visit.DayRate != nil || len(chosen.Visit.LaborDays) != 0 {
		t.Fatalf("new visit = %+v", chosen.Visit)
	}
	old := f.view().Visit
	if old.CalledOffAt != nil || old.StartsOn != "2026-12-07" || old.EndsOn != "2026-12-08" || len(old.LaborDays) != 2 || old.ClaimedPay != 20000 || old.DayRate == nil {
		t.Fatalf("old visit = %+v", old)
	}
	if keeps := chosen.Found.Before.Keeps; keeps == nil || keeps.EndsOn != "2026-12-08" {
		t.Fatalf("before = %+v", chosen.Found.Before)
	}
	f.at(chosen.Visit.ID).act("undo", nil, http.StatusOK)
	if after := f.entry(); after != before {
		t.Fatalf("undo left\n%s\nwant\n%s", after, before)
	}
}

func TestAnswerAboutTheRemainingDaysReachesHome(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	f.visitID = f.tc.newVisit(f.caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿德", CrewPhone: "0911000000", StartsOn: "2026-12-09", EndsOn: "2026-12-10", DayRate: agreedPay(3000)})
	f.previousLink = f.tc.assignmentLink(f.visitID)
	*f.tc.clock = time.Date(2026, 12, 9, 2, 0, 0, 0, time.UTC)
	f.worked("2026-12-09")
	asks := f.ask(f.first)
	if asks[0].StartsOn != "2026-12-10" || asks[0].EndsOn != "2026-12-10" {
		t.Fatalf("asked about %+v", asks[0].CrewDates)
	}
	f.answer(asks[0], store.VisitAnswerInput{Answer: store.VisitAskYes}, http.StatusOK)
	if home := f.tc.listedCases()[f.caseID].StandInAnswers; len(home) != 1 || home[0].StartsOn != "2026-12-10" {
		t.Fatalf("home answers = %+v", home)
	}
}
