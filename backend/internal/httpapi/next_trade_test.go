package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestNextTradeIsEarliestUnfinishedStartAfterTheDoneTradeEnds(t *testing.T) {
	t.Parallel()
	doneAt := time.Date(2026, 12, 9, 17, 30, 0, 0, time.UTC)
	plumbing := neighborAssignment(1, "水電", "2026-12-08", "2026-12-10")
	plumbing.DoneAt = &doneAt
	overlapping := neighborAssignment(2, "監工", "2026-12-05", "2026-12-30")
	sameDayEnd := neighborAssignment(3, "清運", "2026-12-10", "2026-12-10")
	finished := neighborAssignment(4, "保護", "2026-12-11", "2026-12-11")
	finished.DoneAt = &doneAt
	painting := neighborAssignment(5, "油漆", "2026-12-12", "2026-12-15")
	carpentry := neighborAssignment(6, "木作", "2026-12-12", "2026-12-14")
	airCon := neighborAssignment(7, "空調", "2026-12-12", "2026-12-14")
	otherCase := neighborAssignment(8, "地板", "2026-12-11", "2026-12-11")
	otherCase.CaseID = 2
	carpentry.CrewName = "阿明"

	got := nextTrade(plumbing, []store.CrewAssignment{airCon, painting, plumbing, overlapping, sameDayEnd, finished, carpentry, otherCase})
	want := nextTradeNotice{AssignmentID: 6, Trade: "木作", CrewName: "阿明", StartsOn: "2026-12-12", DoneTrade: "水電", DoneOn: "2026-12-10", DoneAssignmentID: 1, DoneCrewName: "師傅"}
	if got == nil || !reflect.DeepEqual(*got, want) {
		t.Fatalf("next trade: got %+v want %+v", got, want)
	}
}

func TestNextTradeAfterFinishingEarlyIsTheNextOneIn(t *testing.T) {
	t.Parallel()
	doneAt := time.Date(2026, 12, 28, 3, 0, 0, 0, time.UTC)
	demolition := neighborAssignment(1, "拆除", "2026-12-28", "2027-01-02")
	demolition.DoneAt = &doneAt
	tiling := neighborAssignment(2, "泥作", "2026-12-30", "2026-12-31")
	plumbing := neighborAssignment(3, "水電", "2027-01-05", "2027-01-08")
	if got := nextTrade(demolition, []store.CrewAssignment{demolition, tiling, plumbing}); got == nil || got.AssignmentID != tiling.ID {
		t.Fatalf("next trade = %+v, want the tiler coming on 12/30", got)
	}
	beforeStart := time.Date(2026, 12, 20, 3, 0, 0, 0, time.UTC)
	demolition.DoneAt = &beforeStart
	cleaning := neighborAssignment(4, "清運", "2026-12-22", "2026-12-23")
	if got := nextTrade(demolition, []store.CrewAssignment{demolition, cleaning, tiling}); got == nil || got.AssignmentID != tiling.ID {
		t.Fatalf("next trade = %+v, want nobody from before the visit", got)
	}
}

func TestNextTradeNeedsADoneReportAndALaterTrade(t *testing.T) {
	t.Parallel()
	doneAt := time.Date(2026, 12, 10, 3, 0, 0, 0, time.UTC)
	plumbing := neighborAssignment(1, "水電", "2026-12-08", "2026-12-10")
	carpentry := neighborAssignment(2, "木作", "2026-12-12", "2026-12-14")
	if got := nextTrade(plumbing, []store.CrewAssignment{plumbing, carpentry}); got != nil {
		t.Fatalf("not done yet should have no next trade: %+v", got)
	}
	plumbing.DoneAt = &doneAt
	if got := nextTrade(plumbing, []store.CrewAssignment{plumbing}); got != nil {
		t.Fatalf("last trade should have no next trade: %+v", got)
	}
	carpentry.DoneAt = &doneAt
	if got := nextTrade(plumbing, []store.CrewAssignment{plumbing, carpentry}); got != nil {
		t.Fatalf("finished next trade should be skipped: %+v", got)
	}
}

func TestDoneCrewOffersNextTradeOnScheduleAndActivity(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("王宅")
	otherCaseID := tc.newCase("陳宅")
	schedule := func(id int64, trade, name, startsOn, endsOn string) store.CrewAssignment {
		var assignment store.CrewAssignment
		input := map[string]any{"trade": trade, "crewName": name, "startsOn": startsOn, "endsOn": endsOn}
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", id), input, http.StatusCreated, &assignment)
		return assignment
	}
	reportDone := func(assignment store.CrewAssignment) {
		var link shareLinkResponse
		tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
		client.do(http.MethodPost, "/api/share/"+link.Token+"/done", map[string]any{"name": assignment.CrewName, "photoIds": []int64{}}, http.StatusOK, nil)
	}
	plumbing := schedule(caseID, "水電", "阿德", "2026-12-08", "2026-12-10")
	carpentry := schedule(caseID, "木作", "阿明", "2026-12-12", "2026-12-16")
	painting := schedule(caseID, "油漆", "小林", "2026-12-18", "2026-12-20")
	schedule(otherCaseID, "地板", "陳師傅", "2026-12-11", "2026-12-11")
	reportDone(plumbing)
	reportDone(painting)

	var entries []caseCrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &entries)
	byID := map[int64]caseCrewAssignment{}
	for _, entry := range entries {
		byID[entry.ID] = entry
	}
	doneOn := byID[plumbing.ID].DoneAt.In(taipei).Format(time.DateOnly)
	want := nextTradeNotice{AssignmentID: carpentry.ID, Trade: "木作", CrewName: "阿明", StartsOn: "2026-12-12", DoneTrade: "水電", DoneOn: doneOn, DoneAssignmentID: plumbing.ID, DoneCrewName: "阿德"}
	if got := byID[plumbing.ID].NextTrade; got == nil || !reflect.DeepEqual(*got, want) {
		t.Fatalf("plumbing next trade: got %+v want %+v", got, want)
	}
	if byID[carpentry.ID].NextTrade != nil || byID[painting.ID].NextTrade != nil {
		t.Fatalf("only a done trade with a later trade gets a notice: %+v", entries)
	}

	var activity []activityEntry
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	notices := map[string]*nextTradeNotice{}
	for _, entry := range activity {
		notices[entry.Title] = entry.NextTrade
	}
	if got := notices["水電完工"]; len(activity) != 2 || got == nil || !reflect.DeepEqual(*got, want) {
		t.Fatalf("activity next trade: %+v", activity)
	}
	if notices["油漆完工"] != nil {
		t.Fatalf("last trade should have no notice: %+v", notices["油漆完工"])
	}
}
