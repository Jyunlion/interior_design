package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestChangingPlannedFinishNeedsAReasonAndIsShared(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "工期展延"}, http.StatusCreated, &c)
	path := fmt.Sprintf("/api/cases/%d", c.ID)
	changesPath := path + "/finish-changes"

	tc.do(http.MethodPut, path, map[string]any{"name": "工期展延", "finishOn": "2027-01-31"}, http.StatusOK, nil)
	var changes []store.FinishChange
	tc.do(http.MethodGet, changesPath, nil, http.StatusOK, &changes)
	if len(changes) != 0 {
		t.Fatalf("first planned date is not a change: %+v", changes)
	}

	tc.do(http.MethodPut, path, map[string]any{"name": "工期展延", "finishOn": "2027-02-15", "finishChangeReason": "  "}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, map[string]any{"name": "改名不動工期", "finishOn": "2027-01-31"}, http.StatusOK, nil)
	tc.do(http.MethodPut, path, map[string]any{"name": "工期展延", "finishOn": "2027-02-15", "finishChangeReason": " 業主追加衛浴變更 "}, http.StatusOK, &c)
	if c.FinishOn != "2027-02-15" {
		t.Fatalf("finish = %q", c.FinishOn)
	}
	tc.do(http.MethodGet, changesPath, nil, http.StatusOK, &changes)
	if len(changes) != 1 || changes[0].FromOn != "2027-01-31" || changes[0].ToOn != "2027-02-15" || changes[0].Reason != "業主追加衛浴變更" {
		t.Fatalf("changes = %+v", changes)
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &link)
	var view struct {
		Progress struct {
			FinishChanges []store.FinishChange `json:"finishChanges"`
		} `json:"progress"`
	}
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if len(view.Progress.FinishChanges) != 1 || view.Progress.FinishChanges[0].Reason != "業主追加衛浴變更" {
		t.Fatalf("shared changes = %+v", view.Progress.FinishChanges)
	}

	tc.do(http.MethodGet, "/api/cases/999999/finish-changes", nil, http.StatusNotFound, nil)
	tc.do(http.MethodPut, "/api/cases/999999", map[string]any{"name": "x"}, http.StatusNotFound, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", c.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, path, nil, http.StatusNoContent, nil)
}
