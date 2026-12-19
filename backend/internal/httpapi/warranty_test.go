package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestWarrantyStartsAtClientAcceptance(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "保固測試"}, http.StatusCreated, &c)
	if c.Warranty != nil || c.WarrantyMonths != domain.DefaultWarrantyMonths {
		t.Fatalf("new case warranty: %+v months=%d", c.Warranty, c.WarrantyMonths)
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", c.ID), nil, http.StatusOK, &link)
	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)

	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &c)
	if c.Warranty == nil || c.Warranty.StartsOn != "2026-12-01" || c.Warranty.EndsOn != "2027-12-01" || c.Warranty.Status != domain.WarrantyActive {
		t.Fatalf("warranty after acceptance: %+v", c.Warranty)
	}

	*tc.clock = tc.clock.Add(340 * 24 * time.Hour)
	tc.login()
	var cases []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &cases)
	if len(cases) != 1 || cases[0].Warranty == nil || cases[0].Warranty.Status != domain.WarrantyExpiring || cases[0].Warranty.DaysLeft != 25 {
		t.Fatalf("listed warranty: %+v", cases[0].Warranty)
	}
}

func TestWarrantyCanBeEnteredByHand(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "舊案", "warrantyStart": "2026-03-01", "warrantyMonths": 24}, http.StatusCreated, &c)
	if c.Warranty == nil || c.Warranty.EndsOn != "2028-03-01" {
		t.Fatalf("manual warranty: %+v", c.Warranty)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", c.ID), map[string]any{"name": "舊案", "warrantyStart": "2026/03/01"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", c.ID), map[string]any{"name": "舊案", "warrantyMonths": 121}, http.StatusBadRequest, nil)
}
