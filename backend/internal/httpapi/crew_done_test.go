package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewReportsDoneWithPhotosThroughTheirLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅"}, http.StatusCreated, &c)
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", c.ID), map[string]any{"trade": "水電", "startsOn": "2026-12-14"}, http.StatusCreated, &assignment)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	client.uploadPhotoTo("/api/share/"+progress.Token+"/crew-photos", http.StatusBadRequest, nil)

	var kept, dropped map[string]int64
	client.uploadPhotoTo("/api/share/"+link.Token+"/crew-photos", http.StatusCreated, &kept)
	client.uploadPhotoTo("/api/share/"+link.Token+"/crew-photos", http.StatusCreated, &dropped)
	if _, body := client.fetch(fmt.Sprintf("/api/share/%s/photos/%d", link.Token, kept["id"])); len(body) == 0 {
		t.Fatal("crew should see their own upload")
	}
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, kept["id"]), nil, http.StatusNotFound, nil)
	designerPhoto := tc.uploadPhoto(c.ID)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link.Token, designerPhoto.ID), nil, http.StatusNotFound, nil)

	done := "/api/share/" + link.Token + "/done"
	client.do(http.MethodPost, done, map[string]any{"name": " ", "photoIds": []int64{}}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, done, map[string]any{"name": "阿明", "photoIds": []int64{designerPhoto.ID}}, http.StatusBadRequest, nil)
	var view shareView
	client.do(http.MethodPost, done, map[string]any{"name": "阿明", "note": "管線已試壓", "photoIds": []int64{kept["id"]}}, http.StatusOK, &view)
	if view.Crew.DoneAt == nil || view.Crew.DoneBy != "阿明" || view.Crew.DoneNote != "管線已試壓" || len(view.Crew.PhotoIDs) != 1 || view.Crew.PhotoIDs[0] != kept["id"] {
		t.Fatalf("done view: %+v", view.Crew)
	}
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link.Token, dropped["id"]), nil, http.StatusNotFound, nil)

	var schedule []store.CrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", c.ID), nil, http.StatusOK, &schedule)
	if len(schedule) != 1 || schedule[0].DoneBy != "阿明" || len(schedule[0].PhotoIDs) != 1 {
		t.Fatalf("schedule: %+v", schedule)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 1 || activity[0].Kind != store.ActivityCrewDone || activity[0].Title != "水電完工" || activity[0].Detail != "管線已試壓" {
		t.Fatalf("activity: %+v", activity)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", c.ID), map[string]any{"logDate": "2026-12-14", "summary": "水電：管線已試壓", "photoIds": []int64{kept["id"]}}, http.StatusCreated, nil)
	client.fetch(fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, kept["id"]))
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link.Token, kept["id"]), nil, http.StatusOK, nil)
	var progressView shareView
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &progressView)
	if len(progressView.Progress.SiteLogs) != 1 || len(progressView.Progress.SiteLogs[0].PhotoIDs) != 1 {
		t.Fatalf("site log with crew photo: %+v", progressView.Progress.SiteLogs)
	}

	for range store.MaxCrewUploads - 1 {
		client.uploadPhotoTo("/api/share/"+link.Token+"/crew-photos", http.StatusCreated, nil)
	}
	client.uploadPhotoTo("/api/share/"+link.Token+"/crew-photos", http.StatusConflict, nil)
}
