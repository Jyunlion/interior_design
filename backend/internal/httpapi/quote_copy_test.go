package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCopyQuoteFromPastCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var past store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林小姐 30 坪", "areaPing": 30}, http.StatusCreated, &past)
	var first store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", past.ID), nil, http.StatusCreated, &first)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", first.ID), map[string]any{"items": []map[string]any{
		item("木作", "平釘天花板", "坪", 30000, 3800), item("油漆", "全室乳膠漆", "坪", 30000, 1200),
	}}, http.StatusOK, &first)

	var fresh store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "陳先生 新案"}, http.StatusCreated, &fresh)
	var empty store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "沒有報價的案件"}, http.StatusCreated, &empty)

	var sources []store.QuoteSource
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quote-sources", fresh.ID), nil, http.StatusOK, &sources)
	if len(sources) != 1 || sources[0].QuoteID != first.ID || sources[0].ItemCount != 2 || sources[0].CaseName != "林小姐 30 坪" || sources[0].AreaPing != 30 {
		t.Fatalf("sources = %+v", sources)
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quote-sources", past.ID), nil, http.StatusOK, &sources)
	if len(sources) != 0 {
		t.Fatalf("own case should be excluded: %+v", sources)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", fresh.ID), createQuoteRequest{CopyFromQuoteID: 99999}, http.StatusBadRequest, nil)
	var copied store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", fresh.ID), createQuoteRequest{CopyFromQuoteID: first.ID}, http.StatusCreated, &copied)
	if copied.Version != 1 || copied.Status != store.QuoteDraft || len(copied.Items) != 2 || copied.Total != first.Total {
		t.Fatalf("copied quote = %+v", copied)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", past.ID), createQuoteRequest{CopyFromQuoteID: copied.ID}, http.StatusConflict, nil)
}
