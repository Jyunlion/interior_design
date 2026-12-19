package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestProgressLinkShowsWarrantyCardAfterAcceptance(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "保固卡", "warrantyMonths": 24}, http.StatusCreated, &c)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)

	var view shareView
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if view.Progress.Warranty != nil {
		t.Fatalf("warranty before acceptance: %+v", view.Progress.Warranty)
	}

	var acceptance shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", c.ID), nil, http.StatusOK, &acceptance)
	client.do(http.MethodPost, "/api/share/"+acceptance.Token+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, nil)

	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	warranty := view.Progress.Warranty
	if warranty == nil || warranty.StartsOn != "2026-12-01" || warranty.EndsOn != "2028-12-01" || warranty.Months != 24 ||
		warranty.Status != domain.WarrantyActive || warranty.DaysLeft != 731 {
		t.Fatalf("warranty after acceptance: %+v", warranty)
	}
}

func TestProgressLinkWarrantyCardShowsExpiredWarranty(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "舊案", "warrantyStart": "2024-06-15", "warrantyMonths": 12}, http.StatusCreated, &c)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)

	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	warranty := view.Progress.Warranty
	if warranty == nil || warranty.EndsOn != "2025-06-15" || warranty.Status != domain.WarrantyExpired || warranty.DaysLeft >= 0 {
		t.Fatalf("expired warranty: %+v", warranty)
	}
}
