package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestClientPicksOneOptionPerSelection(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅"}, http.StatusCreated, &c)
	listPath := fmt.Sprintf("/api/cases/%d/selections", c.ID)
	var oak, walnut, tiles store.Selection
	tc.do(http.MethodPost, listPath, store.SelectionInput{Location: "主臥", Item: "地板", Spec: "白橡木"}, http.StatusCreated, &oak)
	tc.do(http.MethodPost, listPath, store.SelectionInput{Location: "主臥", Item: "地板", Spec: "胡桃木"}, http.StatusCreated, &walnut)
	tc.do(http.MethodPost, listPath, store.SelectionInput{Location: "浴室", Item: "壁磚", Spec: "霧面白 30x60"}, http.StatusCreated, &tiles)

	var withSummary store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &withSummary)
	if withSummary.Summary.PendingSelections != 2 {
		t.Fatalf("pending selections count items, not options: %d", withSummary.Summary.PendingSelections)
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", c.ID), nil, http.StatusOK, &link)
	client := tc.anonymous()
	confirmPath := "/api/share/" + link.Token + "/confirm"
	client.do(http.MethodPost, confirmPath, confirmRequest{Name: "林先生"}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, confirmPath, confirmRequest{Name: "林先生", Choices: []int64{oak.ID, walnut.ID}, Seen: tc.seenSelections(link.Token)}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, confirmPath, confirmRequest{Name: "林先生", Choices: []int64{999999}, Seen: tc.seenSelections(link.Token)}, http.StatusConflict, nil)

	var view shareView
	client.do(http.MethodPost, confirmPath, confirmRequest{Name: "林先生", Choices: []int64{walnut.ID, tiles.ID}, Seen: tc.seenSelections(link.Token)}, http.StatusOK, &view)
	status := map[int64]store.SelectionStatus{}
	for _, selection := range view.Selections {
		status[selection.ID] = selection.Status
	}
	if status[oak.ID] != store.SelectionDeclined || status[walnut.ID] != store.SelectionConfirmed || status[tiles.ID] != store.SelectionConfirmed {
		t.Fatalf("statuses = %v", status)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d", oak.ID), store.SelectionInput{Item: "地板", Spec: "改"}, http.StatusConflict, nil)

	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &withSummary)
	if withSummary.Summary.PendingSelections != 0 || withSummary.Summary.SignedDocumentsCount != 1 {
		t.Fatalf("summary after confirm = %+v", withSummary.Summary)
	}
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	var progressView shareView
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &progressView)
	if len(progressView.Progress.Selections) != 2 {
		t.Fatalf("progress shows only confirmed options: %+v", progressView.Progress.Selections)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) == 0 || activity[0].Title != "選材 2 項" {
		t.Fatalf("activity = %+v", activity)
	}
}
