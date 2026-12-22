package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestDesignerRecordsMaterialSelections(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "陳宅"}, http.StatusCreated, &c)
	listPath := fmt.Sprintf("/api/cases/%d/selections", c.ID)

	tc.do(http.MethodPost, listPath, store.SelectionInput{Item: "地磚"}, http.StatusBadRequest, nil)
	sample := tc.uploadPhoto(c.ID)
	var tile store.Selection
	tc.do(http.MethodPost, listPath, store.SelectionInput{
		Location: " 客浴 ", Item: "地磚", Spec: "冠軍 30x60 霧面灰", PhotoIDs: []int64{sample.ID},
	}, http.StatusCreated, &tile)
	if tile.Location != "客浴" || tile.Status != store.SelectionDraft || len(tile.PhotoIDs) != 1 {
		t.Fatalf("created = %+v", tile)
	}
	var paint store.Selection
	tc.do(http.MethodPost, listPath, store.SelectionInput{Location: "主臥", Item: "牆面漆", Spec: "得利 A986 雲霧白"}, http.StatusCreated, &paint)

	path := fmt.Sprintf("/api/selections/%d", tile.ID)
	tc.do(http.MethodPut, path, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "冠軍 60x60 霧面灰", Note: "需先確認庫存"}, http.StatusOK, &tile)
	if tile.Spec != "冠軍 60x60 霧面灰" || tile.Note != "需先確認庫存" || len(tile.PhotoIDs) != 0 {
		t.Fatalf("updated = %+v", tile)
	}

	tc.anonymous().do(http.MethodGet, listPath, nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", paint.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/selections/%d", paint.ID), nil, http.StatusNotFound, nil)

	var selections []store.Selection
	tc.do(http.MethodGet, listPath, nil, http.StatusOK, &selections)
	if len(selections) != 1 || selections[0].ID != tile.ID {
		t.Fatalf("selections = %+v", selections)
	}

	var export caseExport
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", c.ID), nil, http.StatusOK, &export)
	if len(export.Selections) != 1 {
		t.Fatalf("export selections = %+v", export.Selections)
	}
}

func TestClientConfirmsMaterialSelections(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅"}, http.StatusCreated, &c)
	listPath := fmt.Sprintf("/api/cases/%d/selections", c.ID)
	sample := tc.uploadPhoto(c.ID)
	other := tc.uploadPhoto(c.ID)
	var tile store.Selection
	tc.do(http.MethodPost, listPath, store.SelectionInput{Item: "地磚", Spec: "冠軍 60x60 霧面灰", PhotoIDs: []int64{sample.ID}}, http.StatusCreated, &tile)
	tc.do(http.MethodPost, listPath, store.SelectionInput{Item: "牆面漆", Spec: "得利 A986"}, http.StatusCreated, nil)

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", c.ID), nil, http.StatusOK, &link)
	client := tc.anonymous()
	var view shareView
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if view.Kind != store.ShareSelections || len(view.Selections) != 2 {
		t.Fatalf("share view = %+v", view)
	}
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link.Token, sample.ID), nil, http.StatusOK, nil)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link.Token, other.ID), nil, http.StatusNotFound, nil)

	confirmPath := "/api/share/" + link.Token + "/confirm"
	client.do(http.MethodPost, confirmPath, map[string]string{"name": " "}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, confirmPath, map[string]string{"name": "林小姐"}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, confirmPath, confirmRequest{Name: "林小姐", Choices: tc.waitingSelections(c.ID), Seen: tc.seenSelections(link.Token)}, http.StatusOK, &view)
	for _, selection := range view.Selections {
		if selection.Status != store.SelectionConfirmed || selection.ConfirmedBy != "林小姐" || selection.ConfirmedAt == nil {
			t.Fatalf("confirmed selection = %+v", selection)
		}
	}
	client.do(http.MethodPost, confirmPath, map[string]string{"name": "林小姐"}, http.StatusConflict, nil)

	path := fmt.Sprintf("/api/selections/%d", tile.ID)
	tc.do(http.MethodPut, path, store.SelectionInput{Item: "地磚", Spec: "換別款"}, http.StatusConflict, nil)
	tc.do(http.MethodDelete, path, nil, http.StatusConflict, nil)

	*tc.clock = tc.clock.Add(time.Hour)
	tc.do(http.MethodPost, listPath, store.SelectionInput{Item: "木皮", Spec: "白橡木"}, http.StatusCreated, nil)
	client.do(http.MethodPost, confirmPath, confirmRequest{Name: "林先生", Choices: tc.waitingSelections(c.ID), Seen: tc.seenSelections(link.Token)}, http.StatusOK, nil)

	var progressLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progressLink)
	tc.do(http.MethodPost, listPath, store.SelectionInput{Item: "把手", Spec: "還在挑"}, http.StatusCreated, nil)
	var progressView shareView
	client.do(http.MethodGet, "/api/share/"+progressLink.Token, nil, http.StatusOK, &progressView)
	if progressView.Progress == nil || len(progressView.Progress.Selections) != 3 {
		t.Fatalf("progress selections = %+v", progressView.Progress)
	}
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", progressLink.Token, sample.ID), nil, http.StatusOK, nil)

	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &c)
	if c.Summary.SignedDocumentsCount != 2 {
		t.Fatalf("signed documents = %d", c.Summary.SignedDocumentsCount)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 2 || activity[0].Kind != store.ActivitySelectionsConfirmed || activity[1].Title != "選材 2 項" || activity[1].By != "林小姐" {
		t.Fatalf("activity = %+v", activity)
	}
}
