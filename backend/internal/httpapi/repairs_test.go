package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestClientReportsRepairAfterAcceptance(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "報修測試"}, http.StatusCreated, &c)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	photosPath := "/api/share/" + progress.Token + "/photos"
	repairsPath := "/api/share/" + progress.Token + "/repairs"

	var view shareView
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if view.Progress.CanRepair {
		t.Fatal("repair allowed before acceptance")
	}
	tc.measureRooms(c.ID, store.MeasurementInput{Name: "主臥", LengthCm: 400, WidthCm: 300}, store.MeasurementInput{Name: "客浴", LengthCm: 200, WidthCm: 150})
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if view.Progress.Rooms != nil {
		t.Fatalf("rooms offered before a repair can be reported: %v", view.Progress.Rooms)
	}
	client.do(http.MethodPost, repairsPath, map[string]any{"description": "漏水", "name": "王先生"}, http.StatusConflict, nil)

	var acceptance shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", c.ID), nil, http.StatusOK, &acceptance)
	client.do(http.MethodPost, "/api/share/"+acceptance.Token+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, nil)
	client.uploadPhotoTo("/api/share/"+acceptance.Token+"/photos", http.StatusBadRequest, nil)

	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if !slices.Equal(view.Progress.Rooms, []string{"主臥", "客浴"}) {
		t.Fatalf("rooms to repair = %v", view.Progress.Rooms)
	}

	var uploaded struct{ ID int64 }
	client.uploadPhotoTo(photosPath, http.StatusCreated, &uploaded)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, uploaded.ID), nil, http.StatusOK, nil)
	designerPhoto := tc.uploadPhoto(c.ID)
	for _, unclear := range []map[string]any{
		{"description": " ", "name": "王先生"},
		{"location": "主浴", "name": "王先生"},
		{"name": "王先生", "photoIds": []int64{uploaded.ID}},
	} {
		client.do(http.MethodPost, repairsPath, unclear, http.StatusBadRequest, nil)
	}
	client.do(http.MethodPost, repairsPath, map[string]any{"description": "漏水", "name": "王先生", "photoIds": []int64{designerPhoto.ID}}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, repairsPath, map[string]any{"description": "漏水", "name": "王先生", "photoIds": []int64{1, 2, 3, 4, 5, 6}}, http.StatusBadRequest, nil)

	client.do(http.MethodPost, repairsPath, map[string]any{
		"location": "主浴", "description": "洗手台下方漏水", "name": "王先生", "photoIds": []int64{uploaded.ID},
	}, http.StatusCreated, &view)
	if !view.Progress.CanRepair || len(view.Progress.Repairs) != 1 || view.Progress.Repairs[0].Status != store.RepairOpen {
		t.Fatalf("progress repairs: %+v", view.Progress.Repairs)
	}
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, uploaded.ID), nil, http.StatusOK, nil)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, designerPhoto.ID), nil, http.StatusNotFound, nil)
	var pictured struct{ ID int64 }
	client.uploadPhotoTo(photosPath, http.StatusCreated, &pictured)
	client.do(http.MethodPost, repairsPath, map[string]any{"location": "客浴", "name": "王先生", "photoIds": []int64{pictured.ID}}, http.StatusCreated, &view)
	if len(view.Progress.Repairs) != 2 || view.Progress.Repairs[0].Location != "客浴" || view.Progress.Repairs[0].Description != "" || len(view.Progress.Repairs[0].PhotoIDs) != 1 {
		t.Fatalf("repair by photo and room: %+v", view.Progress.Repairs)
	}
	client.do(http.MethodPost, repairsPath, map[string]any{"description": "再用一次", "name": "王先生", "photoIds": []int64{uploaded.ID}}, http.StatusBadRequest, nil)

	var withSummary store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &withSummary)
	if withSummary.Summary.OpenRepairs != 2 {
		t.Fatalf("open repairs = %d", withSummary.Summary.OpenRepairs)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	reported := false
	for _, entry := range activity {
		reported = reported || (entry.Kind == store.ActivityRepairReported && entry.Title == "報修：主浴" && entry.Detail == "洗手台下方漏水")
	}
	if !reported {
		t.Fatalf("activity: %+v", activity)
	}

	var repairs []store.RepairRequest
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/repairs", c.ID), nil, http.StatusOK, &repairs)
	if len(repairs) != 2 || len(repairs[0].PhotoIDs) != 1 || repairs[0].Reporter != "王先生" {
		t.Fatalf("designer repairs: %+v", repairs)
	}
	var handled store.RepairRequest
	tc.do(http.MethodPost, fmt.Sprintf("/api/repairs/%d/handled", repairs[0].ID), nil, http.StatusOK, &handled)
	if handled.Status != store.RepairHandled || handled.HandledAt == nil {
		t.Fatalf("handled: %+v", handled)
	}
	client.do(http.MethodPost, fmt.Sprintf("/api/repairs/%d/reopen", repairs[0].ID), nil, http.StatusUnauthorized, nil)
	var afterHandling store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &afterHandling)
	if afterHandling.Summary.OpenRepairs != 1 {
		t.Fatalf("open repairs after handling = %d", afterHandling.Summary.OpenRepairs)
	}

	var backup fullExport
	tc.do(http.MethodGet, "/api/export", nil, http.StatusOK, &backup)
	if len(backup.Cases[0].Repairs) != 2 {
		t.Fatalf("exported repairs: %+v", backup.Cases[0].Repairs)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", c.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusNoContent, nil)
}
