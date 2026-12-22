package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type doneReviewFixture struct {
	tc         *testClient
	client     *testClient
	caseID     int64
	token      string
	assignment int64
}

func crewDoneForReview(t *testing.T) doneReviewFixture {
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("林宅")
	token := tc.crewLink(caseID, "水電")
	var schedule []store.CrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &schedule)
	return doneReviewFixture{tc: tc, client: client, caseID: caseID, token: token, assignment: schedule[0].ID}
}

func (f doneReviewFixture) reportDone() {
	f.client.do(http.MethodPost, "/api/share/"+f.token+"/done", map[string]any{"name": "阿明", "note": "配管完成"}, http.StatusOK, nil)
	*f.tc.clock = f.tc.clock.Add(time.Minute)
}

func (f doneReviewFixture) crewDoneToConfirm() int {
	return f.tc.caseSummary(f.caseID).CrewDoneToConfirm
}

func (f doneReviewFixture) crewView() *shareCrew {
	var view shareView
	f.client.do(http.MethodGet, "/api/share/"+f.token, nil, http.StatusOK, &view)
	return view.Crew
}

func TestDesignerConfirmsCrewDoneAndCanUndo(t *testing.T) {
	t.Parallel()
	f := crewDoneForReview(t)
	confirm := fmt.Sprintf("/api/schedule/%d/done-confirmed", f.assignment)
	f.tc.do(http.MethodPut, confirm, store.CrewDoneConfirmInput{Confirmed: true}, http.StatusConflict, nil)
	if f.crewDoneToConfirm() != 0 {
		t.Fatal("a crew that has not reported done is not waiting for confirmation")
	}

	f.reportDone()
	if got := f.crewDoneToConfirm(); got != 1 {
		t.Fatalf("crew done to confirm = %d, want 1", got)
	}
	var assignment store.CrewAssignment
	f.tc.do(http.MethodPut, confirm, store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, &assignment)
	if assignment.DoneConfirmedAt == nil || !assignment.DoneConfirmedAt.Equal(*f.tc.clock) {
		t.Fatalf("confirmed at = %v, want %v", assignment.DoneConfirmedAt, *f.tc.clock)
	}
	if f.crewDoneToConfirm() != 0 {
		t.Fatal("confirmed done must leave the home count")
	}
	if crew := f.crewView(); crew.DoneConfirmedAt == nil {
		t.Fatal("crew link must show the confirmation")
	}
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/rework", f.assignment), store.CrewReworkInput{Note: "補矽利康"}, http.StatusConflict, nil)

	f.tc.do(http.MethodPut, confirm, store.CrewDoneConfirmInput{Confirmed: false}, http.StatusOK, &assignment)
	if assignment.DoneConfirmedAt != nil || f.crewDoneToConfirm() != 1 {
		t.Fatalf("undo confirmation: %+v", assignment.CrewDoneReview)
	}
	f.tc.do(http.MethodPut, confirm, map[string]any{"confirmed": true, "extra": 1}, http.StatusBadRequest, nil)
	f.tc.do(http.MethodPut, "/api/schedule/999999/done-confirmed", store.CrewDoneConfirmInput{Confirmed: true}, http.StatusNotFound, nil)
}

func TestCrewDoneToConfirmSkipsAcceptedCases(t *testing.T) {
	t.Parallel()
	f := crewDoneForReview(t)
	f.reportDone()
	if f.crewDoneToConfirm() != 1 {
		t.Fatal("open case should count its unconfirmed done report")
	}
	f.tc.acceptCase(f.caseID)
	if got := f.crewDoneToConfirm(); got != 0 {
		t.Fatalf("accepted case counted %d crew done reports", got)
	}
}

func TestDesignerRequestsReworkAndCrewReportsItDone(t *testing.T) {
	t.Parallel()
	f := crewDoneForReview(t)
	rework := fmt.Sprintf("/api/schedule/%d/rework", f.assignment)
	reworkDone := "/api/share/" + f.token + "/rework-done"
	f.tc.do(http.MethodPost, rework, store.CrewReworkInput{Note: "補矽利康"}, http.StatusConflict, nil)
	f.reportDone()
	f.client.do(http.MethodPost, reworkDone, map[string]any{"name": "阿明"}, http.StatusConflict, nil)

	f.tc.do(http.MethodPost, rework, store.CrewReworkInput{Note: "  "}, http.StatusBadRequest, nil)
	f.tc.do(http.MethodPost, rework, store.CrewReworkInput{Note: strings.Repeat("補", 301)}, http.StatusBadRequest, nil)
	photos := []int64{f.tc.uploadPhoto(f.caseID).ID, f.tc.uploadPhoto(f.caseID).ID, f.tc.uploadPhoto(f.caseID).ID, f.tc.uploadPhoto(f.caseID).ID}
	f.tc.do(http.MethodPost, rework, store.CrewReworkInput{Note: "補矽利康", PhotoIDs: photos}, http.StatusBadRequest, nil)
	otherCase := f.tc.newCase("陳宅")
	f.tc.do(http.MethodPost, rework, store.CrewReworkInput{Note: "補矽利康", PhotoIDs: []int64{f.tc.uploadPhoto(otherCase).ID}}, http.StatusBadRequest, nil)

	var assignment store.CrewAssignment
	f.tc.do(http.MethodPost, rework, store.CrewReworkInput{Note: strings.Repeat("補", 300), PhotoIDs: photos[:1]}, http.StatusOK, &assignment)
	f.tc.do(http.MethodPost, rework, store.CrewReworkInput{Note: "浴室門檻矽利康沒收邊", PhotoIDs: photos[1:3]}, http.StatusOK, &assignment)
	if assignment.Rework == nil || assignment.Rework.Note != "浴室門檻矽利康沒收邊" || len(assignment.Rework.PhotoIDs) != 2 || assignment.DoneNote != "配管完成" || assignment.DoneAt == nil {
		t.Fatalf("rework keeps the crew report and replaces the request: %+v", assignment)
	}
	if f.crewDoneToConfirm() != 0 {
		t.Fatal("a crew in rework is not waiting for confirmation")
	}

	crew := f.crewView()
	if crew.Rework == nil || crew.Rework.Note != "浴室門檻矽利康沒收邊" || crew.Rework.DoneAt != nil {
		t.Fatalf("crew link rework: %+v", crew.Rework)
	}
	f.client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", f.token, photos[1]), nil, http.StatusOK, nil)
	f.client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", f.token, photos[0]), nil, http.StatusNotFound, nil)
	otherToken := f.tc.crewLink(f.caseID, "木作")
	f.client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", otherToken, photos[1]), nil, http.StatusNotFound, nil)

	*f.tc.clock = f.tc.clock.Add(time.Minute)
	kept := uploadedPhotoID(f.client, "/api/share/"+f.token+"/crew-photos")
	dropped := uploadedPhotoID(f.client, "/api/share/"+f.token+"/crew-photos")
	f.client.do(http.MethodPost, reworkDone, map[string]any{"name": " "}, http.StatusBadRequest, nil)
	f.client.do(http.MethodPost, reworkDone, map[string]any{"name": "阿明", "photoIds": []int64{photos[3]}}, http.StatusBadRequest, nil)
	var view shareView
	f.client.do(http.MethodPost, reworkDone, map[string]any{"name": "阿明", "note": "已重新收邊", "photoIds": []int64{kept}}, http.StatusOK, &view)
	if view.Crew.Rework == nil || view.Crew.Rework.DoneAt == nil || view.Crew.Rework.DoneBy != "阿明" || view.Crew.Rework.DoneNote != "已重新收邊" {
		t.Fatalf("rework done: %+v", view.Crew.Rework)
	}
	if !slices.Contains(view.Crew.PhotoIDs, kept) || slices.Contains(view.Crew.PhotoIDs, dropped) {
		t.Fatalf("rework done photos: %v", view.Crew.PhotoIDs)
	}
	f.client.do(http.MethodPost, reworkDone, map[string]any{"name": "阿明"}, http.StatusConflict, nil)
	if f.crewDoneToConfirm() != 1 {
		t.Fatal("rework done returns the crew to waiting for confirmation")
	}

	var activity []store.Activity
	f.tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) == 0 || activity[0].Kind != store.ActivityCrewReworkDone || activity[0].Title != "水電補做完成" || activity[0].Detail != "已重新收邊" {
		t.Fatalf("activity: %+v", activity)
	}

	f.tc.do(http.MethodPost, rework, store.CrewReworkInput{Note: "還有一處"}, http.StatusOK, &assignment)
	if assignment.Rework.DoneAt != nil || len(assignment.Rework.PhotoIDs) != 0 {
		t.Fatalf("a new rework request clears the last rework report: %+v", assignment.Rework)
	}
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", f.assignment), store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, &assignment)
	f.client.do(http.MethodPost, reworkDone, map[string]any{"name": "阿明"}, http.StatusConflict, nil)
}

func TestCrewResendingDoneClearsConfirmation(t *testing.T) {
	t.Parallel()
	f := crewDoneForReview(t)
	f.reportDone()
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", f.assignment), store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, nil)
	f.reportDone()
	if crew := f.crewView(); crew.DoneConfirmedAt != nil {
		t.Fatal("a new done report must be confirmed again")
	}
}

func TestScheduleCountsOpenPunchItemsOfTheSameTrade(t *testing.T) {
	t.Parallel()
	f := crewDoneForReview(t)
	newPunch := func(trade string) store.PunchItem {
		var item store.PunchItem
		f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", f.caseID), store.PunchItemInput{Description: "插座面板歪", Trade: trade}, http.StatusCreated, &item)
		return item
	}
	waiting := newPunch(" 水電 ")
	reported := newPunch("水電")
	fixed := newPunch("水電")
	newPunch("木作")
	newPunch("")
	otherCase := f.tc.newCase("陳宅")
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", otherCase), store.PunchItemInput{Description: "別案缺失", Trade: "水電"}, http.StatusCreated, nil)
	f.client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/punch-items/%d/fix", f.token, reported.ID), store.PunchFixInput{Name: "阿明"}, http.StatusOK, nil)
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", fixed.ID), nil, http.StatusOK, nil)

	openPunchItems := func() int {
		var schedule []store.CrewAssignment
		f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", f.caseID), nil, http.StatusOK, &schedule)
		return schedule[0].OpenPunchItems
	}
	if got := openPunchItems(); got != 1 {
		t.Fatalf("open punch items = %d, want 1 (only the unreported one of the same trade)", got)
	}
	f.reportDone()
	var assignment store.CrewAssignment
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", f.assignment), store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, &assignment)
	if assignment.OpenPunchItems != 1 || assignment.DoneConfirmedAt == nil {
		t.Fatalf("confirming done is still allowed and returns the count: %+v", assignment)
	}
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", waiting.ID), nil, http.StatusOK, nil)
	if got := openPunchItems(); got != 0 {
		t.Fatalf("open punch items after fixing = %d, want 0", got)
	}
}

func TestScheduleOpenPunchItemsMatchTradeSpellings(t *testing.T) {
	t.Parallel()
	f := crewDoneForReview(t)
	for _, trade := range []string{"水電工程", "水電師傅", "電工"} {
		f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", f.caseID), store.PunchItemInput{Description: "插座面板歪", Trade: trade}, http.StatusCreated, nil)
	}
	var schedule []store.CrewAssignment
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", f.caseID), nil, http.StatusOK, &schedule)
	if got := schedule[0].OpenPunchItems; got != 2 {
		t.Fatalf("open punch items = %d, want 2 (水電工程 and 水電師傅 count for 水電, 電工 does not)", got)
	}
	crew := f.crewView()
	waiting := 0
	for _, item := range crew.PunchItems {
		if item.FixReport == nil {
			waiting++
		}
	}
	if waiting != 2 {
		t.Fatalf("crew link waiting punch items = %d, want 2 for the pre-done reminder", waiting)
	}
}

func TestScheduleQueryCountDoesNotGrowWithPunchItems(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	for _, trade := range []string{"水電", "木作", "油漆"} {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: trade, StartsOn: "2026-12-21"}, http.StatusCreated, nil)
	}
	scheduleQueries := func() int64 {
		before := counter.count.Load()
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, nil)
		return counter.count.Load() - before
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", caseID), store.PunchItemInput{Description: "插座面板歪", Trade: "水電工程"}, http.StatusCreated, nil)
	single := scheduleQueries()
	for _, trade := range []string{"水電", "木工", "油漆師傅", "漆", "泥作", ""} {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", caseID), store.PunchItemInput{Description: "牆面刮傷", Trade: trade}, http.StatusCreated, nil)
	}
	if many := scheduleQueries(); many != single {
		t.Fatalf("schedule with 1 punch item ran %d queries, with 7 ran %d", single, many)
	}
}

func TestCrewLinkKeepsTheReworkRequestAfterReworkDoneAndConfirmation(t *testing.T) {
	t.Parallel()
	f := crewDoneForReview(t)
	f.reportDone()
	photo := f.tc.uploadPhoto(f.caseID).ID
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/rework", f.assignment), store.CrewReworkInput{Note: "浴室門檻矽利康沒收邊", PhotoIDs: []int64{photo}}, http.StatusOK, nil)
	f.client.do(http.MethodPost, "/api/share/"+f.token+"/rework-done", map[string]any{"name": "阿明"}, http.StatusOK, nil)
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", f.assignment), store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, nil)
	crew := f.crewView()
	if crew.Rework == nil || crew.Rework.Note != "浴室門檻矽利康沒收邊" || !slices.Equal(crew.Rework.PhotoIDs, []int64{photo}) {
		t.Fatalf("crew link must keep the rework request: %+v", crew.Rework)
	}
	f.client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", f.token, photo), nil, http.StatusOK, nil)
}

func TestNextTradeIsNotToldATradeInReworkIsDone(t *testing.T) {
	t.Parallel()
	f := crewDoneForReview(t)
	var plumbing, carpentry store.CrewAssignment
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", f.assignment),
		map[string]any{"trade": "水電", "crewName": "阿明", "sameCrew": true, "startsOn": "2026-12-08", "endsOn": "2026-12-10"}, http.StatusOK, &plumbing)
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", f.caseID),
		map[string]any{"trade": "木作", "crewName": "小林", "startsOn": "2026-12-12", "endsOn": "2026-12-14"}, http.StatusCreated, &carpentry)
	var link shareLinkResponse
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", carpentry.ID), nil, http.StatusOK, &link)
	previous := func() crewNeighborStatus {
		var view shareView
		f.client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
		return view.Crew.Neighbors[0].Status
	}
	notified := func() bool {
		var entries []caseCrewAssignment
		f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", f.caseID), nil, http.StatusOK, &entries)
		for _, entry := range entries {
			if entry.ID == plumbing.ID {
				return entry.NextTrade != nil
			}
		}
		t.Fatal("plumbing assignment is missing")
		return false
	}

	f.reportDone()
	if previous() != crewNeighborDone || !notified() {
		t.Fatal("a done trade is shown as done and offers the next trade notice")
	}
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/rework", f.assignment), store.CrewReworkInput{Note: "補矽利康"}, http.StatusOK, nil)
	if got := previous(); got != crewNeighborRework || notified() {
		t.Fatalf("during rework the previous trade is %q and notice offered is %v", got, notified())
	}
	f.client.do(http.MethodPost, "/api/share/"+f.token+"/rework-done", map[string]any{"name": "阿明"}, http.StatusOK, nil)
	if got := previous(); got != crewNeighborDone || !notified() {
		t.Fatalf("after rework the previous trade is %q and notice offered is %v", got, notified())
	}
}
