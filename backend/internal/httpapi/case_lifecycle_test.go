package httpapi

import (
	"fmt"
	"net/http"
	"os"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestArchiveRestoreAndDeleteCase(t *testing.T) {
	t.Parallel()
	photoDir := t.TempDir()
	photos, err := blob.NewDir(photoDir)
	if err != nil {
		t.Fatalf("photo dir: %v", err)
	}
	tc := newTestClientWithStore(t, storetest.OpenWithPhotos(t, photos))
	tc.login()

	var kept, doomed store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "保留案件"}, http.StatusCreated, &kept)
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "要刪除的案件"}, http.StatusCreated, &doomed)
	casePath := fmt.Sprintf("/api/cases/%d", doomed.ID)

	var quote store.Quote
	tc.do(http.MethodPost, casePath+"/quotes", nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("木作", "櫃體", "尺", 10000, 5000)}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	photo := tc.uploadPhoto(doomed.ID)
	tc.do(http.MethodPost, casePath+"/site-logs", map[string]any{"logDate": "2026-12-01", "summary": "拆除", "photoIds": []int64{photo.ID}}, http.StatusCreated, nil)
	tc.do(http.MethodPut, casePath+"/measurements", map[string]any{"items": []map[string]any{{"name": "客廳", "lengthCm": 500, "widthCm": 400}}}, http.StatusOK, nil)
	floor := tc.addSelection(doomed.ID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "橡木"})
	tc.saveSurfaces(doomed.ID, http.StatusOK, surfaceOf("客廳", store.SurfaceFloor, store.SurfaceFinishSpec{SelectionID: floor.ID}))
	tc.do(http.MethodPut, casePath+"/payments", map[string]any{"milestones": []map[string]any{{"name": "訂金", "amount": 15000}}}, http.StatusOK, nil)

	tc.addAgendaLine(doomed.ID, "窗簾")
	tc.answerFirstMeeting(doomed.ID, store.FirstMeetingAnswer{Key: "pets", Picked: []string{"cat"}})
	tc.saveBelongings(doomed.ID, store.Belongings{"shoes": 26}, http.StatusOK)
	tc.saveFirstMeetingPhotos(doomed.ID, store.FirstMeetingPhotosInput{Photos: []store.FirstMeetingPhoto{liked(tc.newInspiration("seen together", store.InspirationBatchInput{}).ID)}})

	var withSummary store.CaseWithSummary
	tc.do(http.MethodGet, casePath, nil, http.StatusOK, &withSummary)
	if withSummary.Summary.SignedDocumentsCount != 1 {
		t.Fatalf("signed documents = %d, want 1", withSummary.Summary.SignedDocumentsCount)
	}

	tc.do(http.MethodDelete, casePath, nil, http.StatusConflict, nil)

	tc.do(http.MethodPost, casePath+"/archive", nil, http.StatusOK, &withSummary)
	if withSummary.ArchivedAt == nil {
		t.Fatal("archivedAt should be set")
	}
	assertCaseIDs(t, tc, "/api/cases", kept.ID)
	assertCaseIDs(t, tc, "/api/cases?archived=true", doomed.ID)
	tc.anonymous().do(http.MethodGet, "/api/share/"+quote.ShareToken, nil, http.StatusOK, nil)

	tc.do(http.MethodPost, casePath+"/unarchive", nil, http.StatusOK, &withSummary)
	if withSummary.ArchivedAt != nil {
		t.Fatal("archivedAt should be cleared")
	}
	assertCaseIDs(t, tc, "/api/cases?archived=true")

	tc.do(http.MethodPost, casePath+"/archive", nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, casePath, nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, casePath, nil, http.StatusNotFound, nil)
	tc.do(http.MethodDelete, casePath, nil, http.StatusNotFound, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/photos/%d", photo.ID), nil, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodGet, "/api/share/"+quote.ShareToken, nil, http.StatusNotFound, nil)
	assertCaseIDs(t, tc, "/api/cases?archived=true")
	assertCaseIDs(t, tc, "/api/cases", kept.ID)

	entries, err := os.ReadDir(photoDir)
	if err != nil {
		t.Fatalf("read photo dir: %v", err)
	}
	if len(entries) != 1 {
		t.Fatalf("photo files = %d, want only the one in the library", len(entries))
	}
}

func TestArchiveUnknownCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.do(http.MethodPost, "/api/cases/999/archive", nil, http.StatusNotFound, nil)
	tc.do(http.MethodPost, "/api/cases/999/unarchive", nil, http.StatusNotFound, nil)
	tc.do(http.MethodDelete, "/api/cases/999", nil, http.StatusNotFound, nil)
}

func assertCaseIDs(t *testing.T, tc *testClient, path string, want ...int64) {
	t.Helper()
	var cases []store.CaseWithSummary
	tc.do(http.MethodGet, path, nil, http.StatusOK, &cases)
	got := make([]int64, len(cases))
	for index, c := range cases {
		got[index] = c.ID
	}
	if !slices.Equal(got, want) {
		t.Fatalf("%s returned cases %v, want %v", path, got, want)
	}
}
