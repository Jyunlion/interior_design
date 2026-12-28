package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type crewDatesPendingTest struct {
	*testClient
	caseID int64
}

func (tc crewDatesPendingTest) summary() store.CaseSummary {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", tc.caseID), nil, http.StatusOK, &c)
	var listed []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &listed)
	if len(listed) != 1 || fmt.Sprint(listed[0].Summary.CrewReschedules, listed[0].Summary.CrewDatesUntold) != fmt.Sprint(c.Summary.CrewReschedules, c.Summary.CrewDatesUntold) {
		tc.t.Fatalf("home and the case page disagree: %+v and %+v", listed, c.Summary)
	}
	return c.Summary
}

func newCrewDatesPendingTest(t *testing.T) (crewDatesPendingTest, store.CrewAssignment, string) {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅"}, http.StatusCreated, &c)
	var visit store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), map[string]any{"trade": "水電", "crewName": "阿明", "startsOn": "2026-12-14", "endsOn": "2026-12-16"}, http.StatusCreated, &visit)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", visit.ID), nil, http.StatusOK, &link)
	return crewDatesPendingTest{testClient: tc, caseID: c.ID}, visit, link.Token
}

func TestACrewAskingForAnotherDayWaitsInTheCaseSummaryUntilAnswered(t *testing.T) {
	t.Parallel()
	tc, visit, token := newCrewDatesPendingTest(t)
	crew := tc.anonymous()
	if asks := tc.summary().CrewReschedules; len(asks) != 0 {
		t.Fatalf("nobody asked yet: %+v", asks)
	}
	ask := func() {
		crew.do(http.MethodPost, "/api/share/"+token+"/reschedule", map[string]any{"name": "阿明", "startsOn": "2026-12-20", "reason": "前一場延誤"}, http.StatusOK, nil)
	}
	ask()
	summary := tc.summary()
	want := store.CrewRescheduleAsk{AssignmentID: visit.ID, Trade: "水電", CrewName: "阿明", CrewDates: store.CrewDates{StartsOn: "2026-12-14", EndsOn: "2026-12-16"}, WantsStartsOn: "2026-12-21"}
	if len(summary.CrewReschedules) != 1 || summary.CrewReschedules[0] != want {
		t.Fatalf("asks = %+v, want the working day %+v", summary.CrewReschedules, want)
	}
	if summary.WaitingSince["crewReschedules"] == "" || len(summary.CrewDatesUntold) != 0 {
		t.Fatalf("waiting since = %v, untold = %+v", summary.WaitingSince, summary.CrewDatesUntold)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/reschedule/dismiss", visit.ID), nil, http.StatusOK, nil)
	if summary := tc.summary(); len(summary.CrewReschedules) != 0 || summary.WaitingSince["crewReschedules"] != "" {
		t.Fatalf("an answered request still waits: %+v", summary)
	}
	ask()
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/reschedule/accept", visit.ID), nil, http.StatusOK, nil)
	if summary := tc.summary(); len(summary.CrewReschedules) != 0 {
		t.Fatalf("an accepted request still waits: %+v", summary.CrewReschedules)
	}
}

func TestAMovedVisitIsUntoldUntilTheCrewHearsTheNewDates(t *testing.T) {
	t.Parallel()
	tc, visit, token := newCrewDatesPendingTest(t)
	move := func(startsOn, endsOn string) {
		tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", visit.ID), map[string]any{"trade": "水電", "crewName": "阿明", "startsOn": startsOn, "endsOn": endsOn}, http.StatusOK, nil)
	}
	tell := func(startsOn, endsOn string) {
		*tc.clock = tc.clock.Add(time.Second)
		tc.do(http.MethodPost, "/api/crew-dates-told", store.CrewDatesToldInput{Visits: []store.CrewDatesTold{{ID: visit.ID, StartsOn: startsOn, EndsOn: endsOn}}}, http.StatusOK, nil)
	}
	expect := func(when, startsOn, knownStartsOn string) {
		t.Helper()
		untold := tc.summary().CrewDatesUntold
		if startsOn == "" {
			if len(untold) != 0 {
				t.Fatalf("%s: untold = %+v, want none", when, untold)
			}
			return
		}
		if len(untold) != 1 || untold[0].StartsOn != startsOn || untold[0].KnownStartsOn != knownStartsOn || untold[0].AssignmentID != visit.ID {
			t.Fatalf("%s: untold = %+v, want %s instead of %s", when, untold, startsOn, knownStartsOn)
		}
	}

	move("2026-12-15", "2026-12-17")
	expect("moved before the crew heard any date", "", "")
	tell("2026-12-15", "2026-12-17")
	expect("told the current dates", "", "")
	move("2026-12-22", "2026-12-23")
	expect("moved after it was sent", "2026-12-22", "2026-12-15")
	tell("2026-12-22", "2026-12-23")
	expect("told again", "", "")
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/confirm", confirmRequest{Name: "阿明", Seen: []string{tc.shownPage(token)}}, http.StatusOK, nil)
	move("2026-12-28", "2026-12-29")
	expect("moved after the crew confirmed", "2026-12-28", "2026-12-22")
	tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, nil)
	expect("the crew opened the link", "", "")
}

func TestAVisitCalledOffNoLongerWaitsForAnAnswer(t *testing.T) {
	t.Parallel()
	tc, visit, token := newCrewDatesPendingTest(t)
	crew := tc.anonymous()
	crew.shareView(token)
	crew.do(http.MethodPost, "/api/share/"+token+"/reschedule", map[string]any{"name": "阿明", "startsOn": "2026-12-20", "reason": "前一場延誤"}, http.StatusOK, nil)
	if asks := tc.summary().CrewReschedules; len(asks) != 1 {
		t.Fatalf("asks = %+v", asks)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/leftover-visits/call-off", tc.caseID), store.VisitsCalledOffInput{VisitIDs: []int64{visit.ID}}, http.StatusOK, nil)
	if summary := tc.summary(); len(summary.CrewReschedules) != 0 || len(summary.CrewDatesUntold) != 0 {
		t.Fatalf("a visit that was called off should not wait: %+v %+v", summary.CrewReschedules, summary.CrewDatesUntold)
	}
}
