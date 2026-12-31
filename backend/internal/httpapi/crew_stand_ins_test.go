package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type standInFixture struct {
	tc            *testClient
	caseID        int64
	visitID       int64
	first, second store.CrewContact
	previousLink  string
}

func newStandInFixture(t *testing.T) standInFixture {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅", "clientName": "王小姐", "clientPhone": "0987654321", "address": "台北市信義區松仁路 100 號 5 樓"}, http.StatusCreated, &c)
	f := standInFixture{tc: tc, caseID: c.ID}
	tc.newContact(store.CrewContactInput{Name: "阿德", Phone: "0911000000", Trades: []string{"水電"}})
	f.first, f.second = tc.twoCrews()
	tc.newContact(store.CrewContactInput{Name: "阿木", Trades: []string{"木作"}})
	f.visitID = tc.newVisit(c.ID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿德", CrewPhone: "0911000000", StartsOn: "2026-12-09", EndsOn: "2026-12-10", AgreedPay: agreedPay(30000)})
	f.previousLink = tc.assignmentLink(f.visitID)
	tc.anonymous().shareView(f.previousLink)
	return f
}

func (tc *testClient) newVisit(caseID int64, input store.CrewAssignmentInput) int64 {
	tc.t.Helper()
	var visit store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), input, http.StatusCreated, &visit)
	return visit.ID
}

func (f standInFixture) act(action string, input any, wantStatus int) store.StandIn {
	f.tc.t.Helper()
	var view store.StandIn
	path := fmt.Sprintf("/api/schedule/%d/stand-in/%s", f.visitID, action)
	if wantStatus != http.StatusOK {
		f.tc.do(http.MethodPost, path, input, wantStatus, nil)
		return view
	}
	f.tc.do(http.MethodPost, path, input, wantStatus, &view)
	return view
}

func (f standInFixture) view() store.StandIn {
	f.tc.t.Helper()
	var view store.StandIn
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/schedule/%d/stand-in", f.visitID), nil, http.StatusOK, &view)
	return view
}

func (f standInFixture) ask(contacts ...store.CrewContact) []store.VisitAsk {
	f.tc.t.Helper()
	ids := []int64{}
	for _, contact := range contacts {
		ids = append(ids, contact.ID)
	}
	view := f.act("asks", store.VisitAsksInput{CrewContactIDs: ids}, http.StatusOK)
	asks := []store.VisitAsk{}
	for _, contact := range contacts {
		index := slices.IndexFunc(view.Candidates, func(candidate store.StandInCandidate) bool { return candidate.ContactID == contact.ID })
		if index < 0 || view.Candidates[index].Ask == nil || view.Candidates[index].Ask.ShareToken == "" {
			f.tc.t.Fatalf("no question for %s in %+v", contact.Name, view.Candidates)
		}
		ask := *view.Candidates[index].Ask
		f.tc.do(http.MethodPost, "/api/share-links/"+ask.ShareToken+"/sent", nil, http.StatusNoContent, nil)
		asks = append(asks, ask)
	}
	return asks
}

func (f standInFixture) answer(ask store.VisitAsk, input store.VisitAnswerInput, wantStatus int) {
	f.tc.t.Helper()
	f.tc.anonymous().do(http.MethodPost, "/api/share/"+ask.ShareToken+"/crew-ask", input, wantStatus, nil)
}

func (f standInFixture) stateOf(ask store.VisitAsk) store.VisitAskState {
	f.tc.t.Helper()
	return f.tc.anonymous().shareView(ask.ShareToken).CrewAsk.State
}

func (tc *testClient) standInFor(caseID int64, contact store.CrewContact) {
	tc.t.Helper()
	f := standInFixture{tc: tc, caseID: caseID, visitID: tc.newVisit(caseID, store.CrewAssignmentInput{Trade: "水電", StartsOn: "2027-03-02"})}
	asks := f.ask(contact)
	f.answer(asks[0], store.VisitAnswerInput{Answer: store.VisitAskYes}, http.StatusOK)
	f.act("choose", store.StandInChoiceInput{AskID: asks[0].ID}, http.StatusOK)
}

func TestStandInListsTheSameTradeWithoutVisitsFirst(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	other := f.tc.newCase("林宅")
	f.tc.newVisit(other, store.CrewAssignmentInput{Trade: "水電", CrewName: f.first.Name, StartsOn: "2026-12-10", EndsOn: "2026-12-11", AgreedPay: agreedPay(18000)})
	f.tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/schedule/%d/stand-in", f.visitID), nil, http.StatusUnauthorized, nil)
	names, view := []string{}, f.view()
	for _, candidate := range view.Candidates {
		if candidate.SameTrade {
			names = append(names, candidate.Name)
		}
	}
	if strings.Join(names, "、") != "阿土、阿明" {
		t.Fatalf("same trade in order = %v", names)
	}
	busy := view.Candidates[slices.IndexFunc(view.Candidates, func(candidate store.StandInCandidate) bool { return candidate.Name == "阿明" })]
	if len(busy.Busy) != 1 || busy.Busy[0].CaseName != "林宅" || busy.LastPay == nil || busy.LastPay.Amount != 18000 {
		t.Fatalf("busy crew = %+v", busy)
	}
}

func TestAskedCrewSeesOnlyTheDaysAlreadyBooked(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	other := f.tc.newCase("林宅")
	f.tc.newVisit(other, store.CrewAssignmentInput{Trade: "水電", CrewName: f.first.Name, StartsOn: "2026-12-10", EndsOn: "2026-12-14", AgreedPay: agreedPay(18000)})
	f.tc.newVisit(other, store.CrewAssignmentInput{Trade: "水電", CrewName: f.first.Name, StartsOn: "2027-03-01"})
	calledOff := f.tc.newVisit(other, store.CrewAssignmentInput{Trade: "水電", CrewName: f.first.Name, StartsOn: "2026-12-16"})
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/leftover-visits/call-off", other), map[string]any{"visitIds": []int64{calledOff}}, http.StatusOK, nil)
	f.tc.newVisit(other, store.CrewAssignmentInput{Trade: "水電", CrewName: f.second.Name, StartsOn: "2026-12-17"})
	asks := f.ask(f.first, f.second)

	raw := f.tc.anonymous().rawGet("/api/share/" + asks[0].ShareToken)
	if strings.Contains(raw, "林宅") || strings.Contains(raw, "18000") {
		t.Fatalf("the other case leaks into the question: %s", raw)
	}
	booked := func(ask store.VisitAsk) []string {
		return f.tc.anonymous().shareView(ask.ShareToken).CrewAsk.BookedDays
	}
	if got, want := booked(asks[0]), []string{"2026-12-10", "2026-12-11", "2026-12-12", "2026-12-14"}; !slices.Equal(got, want) {
		t.Fatalf("booked days = %v, want %v", got, want)
	}
	if got, want := booked(asks[1]), []string{"2026-12-17"}; !slices.Equal(got, want) {
		t.Fatalf("booked days of the other crew = %v, want %v", got, want)
	}
}

func TestAskedCrewIsOfferedOnlyDaysTheCaseCanWork(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	ask := f.ask(f.first)[0]
	offered := func() []string { return f.tc.anonymous().shareView(ask.ShareToken).CrewAsk.LaterDays }
	want := []string{"2026-12-10", "2026-12-11", "2026-12-12", "2026-12-14"}
	if got := offered(); !slices.Equal(got, want) {
		t.Fatalf("later days = %v, want %v", got, want)
	}
	for _, day := range want {
		f.answer(ask, store.VisitAnswerInput{Answer: store.VisitAskOtherDates, StartsOn: day}, http.StatusOK)
	}
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", f.caseID), map[string]any{"name": "王宅", "offWeekdays": []int{0, 6}, "extraOffDates": []string{"2026-12-14"}}, http.StatusOK, nil)
	if got, want := offered(), []string{"2026-12-10", "2026-12-11", "2026-12-15"}; !slices.Equal(got, want) {
		t.Fatalf("later days with closed days = %v, want %v", got, want)
	}
	f.act("choose", store.StandInChoiceInput{AskID: ask.ID}, http.StatusOK)
	if got := offered(); got != nil {
		t.Fatalf("a settled question still offers %v", got)
	}
}

func TestAskedCrewAnswersWithoutSeeingTheCase(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	asks := f.ask(f.first, f.second)
	_, page := f.tc.anonymous().shareGet("/api/share/" + asks[0].ShareToken)
	for _, private := range []string{"王宅", "王小姐", "0987654321", "松仁路", "阿德", "30000", "阿土"} {
		if strings.Contains(page, private) {
			t.Fatalf("the question shows %q: %s", private, page)
		}
	}
	if !strings.Contains(page, "台北市信義區") || !strings.Contains(page, "2026-12-09") {
		t.Fatalf("the question misses the district or dates: %s", page)
	}
	if f.tc.listedCases()[f.caseID].StandInAnswers != nil {
		t.Fatal("home shows an answer nobody gave")
	}
	f.answer(asks[0], store.VisitAnswerInput{Answer: "maybe"}, http.StatusBadRequest)
	f.answer(asks[0], store.VisitAnswerInput{Answer: store.VisitAskOtherDates, StartsOn: "2026-12-09"}, http.StatusBadRequest)
	f.answer(asks[0], store.VisitAnswerInput{Answer: store.VisitAskOtherDates, StartsOn: "2026-11-30"}, http.StatusBadRequest)
	f.answer(asks[0], store.VisitAnswerInput{Answer: store.VisitAskOtherDates, StartsOn: "2026-12-14", Note: "早上到"}, http.StatusOK)
	f.answer(asks[1], store.VisitAnswerInput{Answer: store.VisitAskNo}, http.StatusOK)

	home := f.tc.listedCases()[f.caseID].StandInAnswers
	if len(home) != 2 || home[0].AssignmentID != f.visitID || home[0].AnswerStartsOn != "2026-12-14" {
		t.Fatalf("home answers = %+v", home)
	}
	var activities []store.Activity
	f.tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	answered := slices.IndexFunc(activities, func(activity store.Activity) bool {
		return activity.Kind == store.ActivityVisitAnswered && activity.By == "阿明"
	})
	if answered < 0 || activities[answered].Title != "水電 12/9 可以，但要改到 12/14" || activities[answered].AssignmentID != f.visitID {
		t.Fatalf("recent replies = %+v", activities)
	}
	view := f.act("seen", store.VisitAnswersSeenInput{Until: f.tc.clock.Add(time.Minute)}, http.StatusOK)
	if len(f.tc.listedCases()[f.caseID].StandInAnswers) != 0 {
		t.Fatal("home still shows answers the designer saw")
	}
	first := view.Candidates[slices.IndexFunc(view.Candidates, func(candidate store.StandInCandidate) bool { return candidate.ContactID == f.first.ID })]
	if first.Ask.AnswerEndsOn != "2026-12-15" || first.Ask.Note != "早上到" || first.Ask.SentAt == nil || first.Ask.OpenedAt == nil {
		t.Fatalf("answer on the list = %+v", first.Ask)
	}
}

func TestChosenStandInTakesOverAndUndoPutsEverythingBack(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	seen := []string{f.tc.anonymous().shareView(f.previousLink).Fingerprint}
	f.tc.anonymous().do(http.MethodPost, "/api/share/"+f.previousLink+"/confirm", map[string]any{"name": "阿德", "seen": seen}, http.StatusOK, nil)
	asks := f.ask(f.first, f.second)
	f.answer(asks[0], store.VisitAnswerInput{Answer: store.VisitAskOtherDates, StartsOn: "2026-12-14"}, http.StatusOK)
	before, _ := json.Marshal(f.tc.caseScheduleEntry(f.caseID, f.visitID))

	view := f.act("choose", store.StandInChoiceInput{AskID: asks[0].ID}, http.StatusOK)
	if view.Visit.CrewName != "阿明" || view.Visit.StartsOn != "2026-12-14" || view.Visit.EndsOn != "2026-12-15" || view.Visit.AgreedPay != nil || view.Visit.ConfirmedAt != nil {
		t.Fatalf("visit after choosing = %+v", view.Visit)
	}
	found := view.Found
	if found == nil || !found.CanUndo || found.Before.Name != "阿德" || !found.Before.Told || found.Before.StartsOn != "2026-12-09" || len(found.Others) != 1 || found.Others[0].ID != asks[1].ID {
		t.Fatalf("found = %+v", found)
	}
	if chosen, other := f.stateOf(asks[0]), f.stateOf(asks[1]); chosen != store.VisitAskChosen || other != store.VisitAskFilled {
		t.Fatalf("asked crews see %s and %s", chosen, other)
	}
	f.answer(asks[1], store.VisitAnswerInput{Answer: store.VisitAskYes}, http.StatusConflict)
	if status, _, _ := f.tc.closedLink(f.previousLink); status == http.StatusOK {
		t.Fatal("the previous crew still opens the visit")
	}

	if undone := f.act("undo", nil, http.StatusOK); undone.Found != nil {
		t.Fatalf("still found after undo: %+v", undone.Found)
	}
	if after, _ := json.Marshal(f.tc.caseScheduleEntry(f.caseID, f.visitID)); string(after) != string(before) {
		t.Fatalf("undo left the visit at\n%s\nwant\n%s", after, before)
	}
	f.tc.anonymous().shareView(f.previousLink)
	if state := f.stateOf(asks[1]); state != store.VisitAskOpen {
		t.Fatalf("question after undo = %s", state)
	}
}

func TestStandInCannotBeUndoneOnceSomebodyHeard(t *testing.T) {
	t.Parallel()
	for name, tell := range map[string]func(f standInFixture, others []store.VisitAsk){
		"another asked crew": func(f standInFixture, others []store.VisitAsk) {
			f.act("told", store.StandInToldInput{AskIDs: []int64{others[1].ID}}, http.StatusOK)
		},
		"the crew before": func(f standInFixture, _ []store.VisitAsk) {
			f.act("told", store.StandInToldInput{Before: true}, http.StatusOK)
		},
		"the crew that comes": func(f standInFixture, _ []store.VisitAsk) {
			f.tc.do(http.MethodPost, "/api/share-links/"+f.tc.assignmentLink(f.visitID)+"/sent", nil, http.StatusNoContent, nil)
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			f := newStandInFixture(t)
			asks := f.ask(f.first, f.second)
			f.answer(asks[0], store.VisitAnswerInput{Answer: store.VisitAskYes}, http.StatusOK)
			f.act("choose", store.StandInChoiceInput{AskID: asks[0].ID}, http.StatusOK)
			tell(f, asks)
			if f.view().Found.CanUndo {
				t.Fatal("undo is still offered")
			}
			f.act("undo", nil, http.StatusConflict)
		})
	}
}

func TestStandInForAVisitWithoutACrewKeepsTheAgreedPay(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	f.visitID = f.tc.newVisit(f.caseID, store.CrewAssignmentInput{Trade: "水電", StartsOn: "2026-12-16", AgreedPay: agreedPay(12000)})
	asks := f.ask(f.first)
	view := f.act("choose", store.StandInChoiceInput{AskID: asks[0].ID}, http.StatusOK)
	if view.Visit.CrewName != "阿明" || view.Visit.AgreedPay == nil || *view.Visit.AgreedPay != 12000 || view.Found.Before.Told {
		t.Fatalf("visit = %+v, found = %+v", view.Visit, view.Found)
	}
}

func TestVisitQuestionClosesPolitely(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	asks := f.ask(f.first)
	path := fmt.Sprintf("/api/schedule/%d", f.visitID)
	visit := store.CrewAssignmentInput{Trade: "水電", CrewName: "阿德", CrewPhone: "0911000000", StartsOn: "2026-12-11", EndsOn: "2026-12-12"}
	f.tc.do(http.MethodPut, path, visit, http.StatusOK, nil)
	if state := f.stateOf(asks[0]); state != store.VisitAskChanged {
		t.Fatalf("state after moving the visit = %s", state)
	}
	f.act("choose", store.StandInChoiceInput{AskID: asks[0].ID}, http.StatusConflict)
	visit.StartsOn, visit.EndsOn = "2026-12-09", "2026-12-10"
	f.tc.do(http.MethodPut, path, visit, http.StatusOK, nil)
	*f.tc.clock = f.tc.clock.AddDate(0, 0, 10)
	if state := f.stateOf(asks[0]); state != store.VisitAskOver {
		t.Fatalf("state after the visit = %s", state)
	}
	f.answer(asks[0], store.VisitAnswerInput{Answer: store.VisitAskYes}, http.StatusConflict)
	f.tc.do(http.MethodDelete, path, nil, http.StatusNoContent, nil)
	if status, closed, _ := f.tc.closedLink(asks[0].ShareToken); status == http.StatusOK || !strings.Contains(closed.Message, "不用麻煩您了") {
		t.Fatalf("link of a deleted visit = %d %+v", status, closed)
	}
}

func TestVisitQuestionRefusesATradeNamingTheClient(t *testing.T) {
	t.Parallel()
	f := newStandInFixture(t)
	f.visitID = f.tc.newVisit(f.caseID, store.CrewAssignmentInput{Trade: "王小姐家水電", StartsOn: "2026-12-16"})
	f.act("asks", store.VisitAsksInput{CrewContactIDs: []int64{f.first.ID}}, http.StatusBadRequest)
	f.act("asks", store.VisitAsksInput{}, http.StatusBadRequest)
}

func TestStandInStartsWithoutTheFirstCrewsArrivalAndUndoBringsItBack(t *testing.T) {
	t.Parallel()
	for name, snapshotFromBefore := range map[string]bool{"remembered now": false, "remembered by an earlier version": true} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			env := newBackupTestEnv(t)
			tc := env.testClient
			tc.login()
			site := tc.siteToTakeOver()
			tc.anonymous().do(http.MethodPost, "/api/share/"+site.token+"/confirm", map[string]string{"name": "阿彩"}, http.StatusOK, nil)
			tc.takeOver(site.token, site.fine(), http.StatusOK)
			tc.leaves(site.token, store.LeaveInput{Name: "阿彩", Seen: tc.shareView(site.token).Crew.Leave.Seen}, http.StatusOK)
			before := tc.scheduled(site.caseID, site.after)
			if before.ArrivedAt == nil || before.TakeOver == nil || len(before.Leaves) != 1 {
				t.Fatalf("the first crew's own records = %+v", before)
			}
			second := tc.newContact(store.CrewContactInput{Name: "阿漆", Phone: "0922333444", Trades: []string{"油漆"}})
			path := fmt.Sprintf("/api/schedule/%d/stand-in/", site.after)

			*tc.clock = tc.clock.Add(time.Hour)
			tc.do(http.MethodPost, path+"choose", store.StandInChoiceInput{ContactID: second.ID}, http.StatusOK, nil)

			if came := tc.scheduled(site.caseID, site.after); came.CrewName != "阿漆" || came.ArrivedAt != nil || came.TakeOver != nil || len(came.Leaves) != 0 {
				t.Fatalf("the stand-in inherits arrival %v, take-over %+v, leaves %+v", came.ArrivedAt, came.TakeOver, came.Leaves)
			}
			if snapshotFromBefore {
				if _, err := env.db.Exec(`UPDATE crew_stand_ins SET before_visit = CAST(CAST(before_visit AS jsonb) - 'takeOvers' - 'leaveChecks' - 'fixesSent' AS TEXT)`); err != nil {
					t.Fatal(err)
				}
				before.TakeOver, before.Leaves = nil, nil
			}

			tc.do(http.MethodPost, path+"undo", nil, http.StatusOK, nil)

			want, _ := json.Marshal(before)
			if got, _ := json.Marshal(tc.scheduled(site.caseID, site.after)); string(got) != string(want) {
				t.Fatalf("undo left the visit at\n%s\nwant\n%s", got, want)
			}
		})
	}
}

func TestStandInWhoArrivedCannotBeUndone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	second := tc.newContact(store.CrewContactInput{Name: "阿漆", Phone: "0922333444", Trades: []string{"油漆"}})
	path := fmt.Sprintf("/api/schedule/%d/stand-in/", site.after)
	tc.do(http.MethodPost, path+"choose", store.StandInChoiceInput{ContactID: second.ID}, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(time.Hour)

	var view shareView
	tc.anonymous().do(http.MethodPost, "/api/share/"+tc.assignmentLink(site.after)+"/arrived", nil, http.StatusOK, &view)

	if view.Crew.ArrivedAt == nil || !view.Crew.ArrivedAt.Equal(*tc.clock) {
		t.Fatalf("the stand-in arrived at %v, want %v", view.Crew.ArrivedAt, *tc.clock)
	}
	tc.do(http.MethodPost, path+"undo", nil, http.StatusConflict, nil)
}

func TestUndoingAStandInKeepsThatTheFixWasSent(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	site := tc.siteToTakeOver()
	site.reportProblem(tc, "轉角撞凹")
	sentAt := site.askForFix(tc, site.before).Fix.SentAt
	second := tc.newContact(store.CrewContactInput{Name: "阿木", Phone: "0922333444", Trades: []string{"木作"}})
	path := fmt.Sprintf("/api/schedule/%d/stand-in/", site.before)

	*tc.clock = tc.clock.Add(time.Hour)
	tc.do(http.MethodPost, path+"choose", store.StandInChoiceInput{ContactID: second.ID}, http.StatusOK, nil)
	if fix := site.issues(tc)[0].Fix; fix.SentAt != nil {
		t.Fatalf("the stand-in has not heard about the fix: %+v", fix)
	}
	tc.do(http.MethodPost, path+"undo", nil, http.StatusOK, nil)

	if fix := site.issues(tc)[0].Fix; sentAt == nil || fix.SentAt == nil || !fix.SentAt.Equal(*sentAt) {
		t.Fatalf("after undo the fix was sent at %v, want %v", fix.SentAt, sentAt)
	}
}
