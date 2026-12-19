package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func crewWithLeftovers(t *testing.T) (*testClient, *testClient, int64, string, []store.CrewUnfinishedItem) {
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("林宅")
	token := tc.crewLink(caseID, "水電")
	tc.confirmedQuoteVersion(caseID,
		costedItem("水電", "總開關箱", "組", 1000, "", ""),
		costedItem("水電", "浴室插座", "組", 2000, "", ""),
		costedItem("水電", "陽台燈", "組", 1000, "", ""),
	)
	var view shareView
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	items := view.Crew.Work.Items
	client.do(http.MethodPost, "/api/share/"+token+"/done", map[string]any{
		"name": "阿明", "unfinishedItemKeys": []string{items[1].Key, items[2].Key},
	}, http.StatusOK, &view)
	if len(view.Crew.Unfinished) != 2 {
		t.Fatalf("unfinished after done: %+v", view.Crew.Unfinished)
	}
	*tc.clock = tc.clock.Add(time.Hour)
	return tc, client, caseID, token, view.Crew.Unfinished
}

func TestCrewReportsLeftoverItemsDoneWithPhotos(t *testing.T) {
	t.Parallel()
	tc, client, caseID, token, leftovers := crewWithLeftovers(t)
	leftover := "/api/share/" + token + "/leftover-done"

	client.do(http.MethodPost, leftover, map[string]any{"name": "阿明", "itemKeys": []string{}}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, leftover, map[string]any{"name": " ", "itemKeys": []string{leftovers[0].Key}}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, leftover, map[string]any{"name": "阿明", "itemKeys": []string{"quote:1:99"}}, http.StatusConflict, nil)
	client.do(http.MethodPost, leftover, map[string]any{"name": "阿明", "itemKeys": []string{leftovers[0].Key}, "extra": 1}, http.StatusBadRequest, nil)

	var kept, dropped map[string]int64
	client.uploadPhotoTo("/api/share/"+token+"/crew-photos", http.StatusCreated, &kept)
	client.uploadPhotoTo("/api/share/"+token+"/crew-photos", http.StatusCreated, &dropped)
	designerPhoto := tc.uploadPhoto(caseID)
	client.do(http.MethodPost, leftover, map[string]any{"name": "阿明", "itemKeys": []string{leftovers[0].Key}, "photoIds": []int64{designerPhoto.ID}}, http.StatusBadRequest, nil)

	var view shareView
	client.do(http.MethodPost, leftover, map[string]any{
		"name": "阿明", "note": "插座補裝好了", "itemKeys": []string{leftovers[0].Key}, "photoIds": []int64{kept["id"]},
	}, http.StatusOK, &view)
	if len(view.Crew.Unfinished) != 1 || view.Crew.Unfinished[0].Key != leftovers[1].Key {
		t.Fatalf("unfinished after leftover: %+v", view.Crew.Unfinished)
	}
	if len(view.Crew.PhotoIDs) != 1 || view.Crew.PhotoIDs[0] != kept["id"] {
		t.Fatalf("leftover photos: %+v", view.Crew.PhotoIDs)
	}
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", token, dropped["id"]), nil, http.StatusNotFound, nil)
	client.do(http.MethodPost, leftover, map[string]any{"name": "阿明", "itemKeys": []string{leftovers[0].Key}}, http.StatusConflict, nil)

	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) < 2 || activity[0].Kind != store.ActivityCrewLeftoverDone || activity[0].Title != "水電補完 1 項" ||
		activity[0].By != "阿明" || activity[0].Detail != "插座補裝好了" || activity[0].CaseID != caseID {
		t.Fatalf("activity: %+v", activity)
	}
	if crewDoneTitle(activity) != "水電完工（1 項未完成）" {
		t.Fatalf("crew done activity: %+v", activity)
	}

	*tc.clock = tc.clock.Add(time.Hour)
	client.do(http.MethodPost, leftover, map[string]any{"name": "阿明", "itemKeys": []string{leftovers[1].Key}}, http.StatusOK, &view)
	if len(view.Crew.Unfinished) != 0 || len(view.Crew.PhotoIDs) != 1 {
		t.Fatalf("after finishing all: %+v", view.Crew)
	}
	var schedule []store.CrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &schedule)
	if len(schedule) != 1 || len(schedule[0].Unfinished) != 0 {
		t.Fatalf("schedule: %+v", schedule)
	}
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if crewDoneTitle(activity) != "水電完工" {
		t.Fatalf("crew done activity after all: %+v", activity)
	}
}

func TestCrewLeftoverNeedsDoneReport(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	token := tc.crewLink(caseID, "木作")
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/leftover-done", map[string]any{"name": "阿明", "itemKeys": []string{"quote:1:0"}}, http.StatusConflict, nil)
}

func TestDesignerMarksLeftoverItemDone(t *testing.T) {
	t.Parallel()
	tc, client, caseID, token, leftovers := crewWithLeftovers(t)
	var schedule []store.CrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &schedule)
	resolve := fmt.Sprintf("/api/schedule/%d/unfinished/resolve", schedule[0].ID)

	client.do(http.MethodPost, resolve, map[string]any{"itemKeys": []string{leftovers[0].Key}}, http.StatusUnauthorized, nil)
	tc.do(http.MethodPost, resolve, map[string]any{"itemKeys": []string{}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/unfinished/resolve", schedule[0].ID+1000), map[string]any{"itemKeys": []string{leftovers[0].Key}}, http.StatusNotFound, nil)

	var assignment store.CrewAssignment
	tc.do(http.MethodPost, resolve, map[string]any{"itemKeys": []string{leftovers[1].Key}}, http.StatusOK, &assignment)
	if len(assignment.Unfinished) != 1 || assignment.Unfinished[0].Key != leftovers[0].Key {
		t.Fatalf("resolved: %+v", assignment.Unfinished)
	}
	var view shareView
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if len(view.Crew.Unfinished) != 1 {
		t.Fatalf("crew view: %+v", view.Crew.Unfinished)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	for _, entry := range activity {
		if entry.Kind == store.ActivityCrewLeftoverDone {
			t.Fatalf("designer resolve should not show as a crew reply: %+v", entry)
		}
	}
}
