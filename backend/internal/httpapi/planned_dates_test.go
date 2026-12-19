package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCasePlannedDatesReachTheClient(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "工期測試", "startOn": "2026-12-15", "finishOn": "2027-02-28"}, http.StatusCreated, &c)
	if c.StartOn != "2026-12-15" || c.FinishOn != "2027-02-28" {
		t.Fatalf("planned dates: %q %q", c.StartOn, c.FinishOn)
	}
	path := fmt.Sprintf("/api/cases/%d", c.ID)
	tc.do(http.MethodPut, path, map[string]any{"name": "工期測試", "finishOn": "2027/02/28"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, map[string]any{"name": "工期測試", "startOn": "2027-03-01", "finishOn": "2027-02-28"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, map[string]any{"name": "工期測試", "finishOn": " 2027-03-15 ", "finishChangeReason": "業主延後交屋"}, http.StatusOK, &c)
	if c.StartOn != "" || c.FinishOn != "2027-03-15" {
		t.Fatalf("updated planned dates: %q %q", c.StartOn, c.FinishOn)
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &link)
	var view struct {
		Case struct {
			StartOn  string `json:"startOn"`
			FinishOn string `json:"finishOn"`
		} `json:"case"`
	}
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if view.Case.FinishOn != "2027-03-15" || view.Case.StartOn != "" {
		t.Fatalf("shared planned dates: %+v", view.Case)
	}
}
