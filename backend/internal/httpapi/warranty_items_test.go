package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestWarrantyItemsReplaceAndValidate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "分項保固", "warrantyStart": "2026-01-10"}, http.StatusCreated, &c)
	path := fmt.Sprintf("/api/cases/%d/warranty-items", c.ID)

	var items []store.WarrantyItem
	tc.do(http.MethodGet, path, nil, http.StatusOK, &items)
	if len(items) != 0 {
		t.Fatalf("new case items: %+v", items)
	}

	body := map[string]any{"items": []map[string]any{
		{"trade": " 防水 ", "months": 60, "note": "浴室、陽台"},
		{"trade": "油漆", "months": 12, "note": ""},
	}}
	tc.do(http.MethodPut, path, body, http.StatusOK, &items)
	if len(items) != 2 || items[0].Trade != "防水" || items[0].Note != "浴室、陽台" || items[0].Warranty == nil ||
		items[0].Warranty.EndsOn != "2031-01-10" || items[1].Warranty.EndsOn != "2027-01-10" {
		t.Fatalf("saved items: %+v", items)
	}

	invalid := []map[string]any{
		{"trade": "", "months": 12},
		{"trade": "水電", "months": 0},
		{"trade": "水電", "months": 121},
		{"trade": "水電", "months": 12, "note": strings.Repeat("字", 101)},
		{"trade": strings.Repeat("工", 21), "months": 12},
	}
	for _, item := range invalid {
		tc.do(http.MethodPut, path, map[string]any{"items": []map[string]any{item}}, http.StatusBadRequest, nil)
	}
	duplicated := []map[string]any{{"trade": "水電", "months": 12}, {"trade": "水電", "months": 24}}
	tc.do(http.MethodPut, path, map[string]any{"items": duplicated}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, map[string]any{"items": []map[string]any{{"trade": "水電", "months": 12, "cost": 1}}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, "/api/cases/999999/warranty-items", map[string]any{"items": []map[string]any{}}, http.StatusNotFound, nil)

	tc.do(http.MethodGet, path, nil, http.StatusOK, &items)
	if len(items) != 2 {
		t.Fatalf("invalid writes changed items: %+v", items)
	}
	tc.do(http.MethodPut, path, map[string]any{"items": []map[string]any{}}, http.StatusOK, &items)
	if len(items) != 0 {
		t.Fatalf("cleared items: %+v", items)
	}
}

func TestProgressLinkWarrantyCardListsTradeItems(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "分項保固卡", "warrantyStart": "2025-06-01", "warrantyMonths": 12}, http.StatusCreated, &c)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/warranty-items", c.ID), map[string]any{"items": []map[string]any{
		{"trade": "防水", "months": 60, "note": "浴室"},
		{"trade": "油漆", "months": 12},
	}}, http.StatusOK, nil)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)

	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	warranty := view.Progress.Warranty
	if warranty == nil || len(warranty.Items) != 2 {
		t.Fatalf("warranty card: %+v", warranty)
	}
	waterproof, paint := warranty.Items[0], warranty.Items[1]
	if waterproof.Trade != "防水" || waterproof.Months != 60 || waterproof.Note != "浴室" || waterproof.EndsOn != "2030-06-01" ||
		waterproof.Status != domain.WarrantyActive || waterproof.StartsOn != "2025-06-01" {
		t.Fatalf("waterproof line: %+v", waterproof)
	}
	if paint.EndsOn != "2026-06-01" || paint.Status != domain.WarrantyExpired {
		t.Fatalf("paint line: %+v", paint)
	}
}

func TestProgressLinkWarrantyCardWithoutItems(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "一般保固", "warrantyStart": "2026-06-01"}, http.StatusCreated, &c)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if view.Progress.Warranty == nil || view.Progress.Warranty.Items == nil || len(view.Progress.Warranty.Items) != 0 {
		t.Fatalf("warranty without items: %+v", view.Progress.Warranty)
	}
}
