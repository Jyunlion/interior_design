package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) quotedCase(name string, areaPing float64, items ...map[string]any) store.Quote {
	tc.t.Helper()
	var created store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": name, "areaPing": areaPing}, http.StatusCreated, &created)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", created.ID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": items}, http.StatusOK, &quote)
	return quote
}

func with(item map[string]any, fields map[string]any) map[string]any {
	for field, value := range fields {
		item[field] = value
	}
	return item
}

func TestPastQuoteBringsNothingOfTheOldClient(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	old := tc.newCase("林宅")
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", old), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{
		with(item("木作", "平釘天花板", "坪", 5000, 3800), map[string]any{"space": "客廳", "note": "林太太要加高"}),
		with(item("木作", "平釘天花板", "坪", 3000, 3800), map[string]any{"space": "主臥"}),
		with(item("油漆", "主牆跳色", "坪", 2000, 1500), map[string]any{"space": "主臥"}),
	}}, http.StatusOK, &quote)

	fresh := tc.newCase("陳宅")
	var past store.PastQuote
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quote-sources/%d", fresh, quote.ID), nil, http.StatusOK, &past)
	want := []store.PastQuoteItem{
		{LineItem: domain.LineItem{Trade: "木作", Name: "平釘天花板", Unit: "坪", QuantityMilli: 8000, UnitPrice: 3800}},
		{LineItem: domain.LineItem{Trade: "油漆", Name: "主牆跳色", Unit: "坪", QuantityMilli: 2000, UnitPrice: 1500}, OneSpace: true},
	}
	if len(past.Items) != len(want) {
		t.Fatalf("items = %+v", past.Items)
	}
	for i := range want {
		if past.Items[i] != want[i] {
			t.Errorf("item %d = %+v, want %+v", i, past.Items[i], want[i])
		}
	}

	sample := tc.createSample()
	var sampleQuotes []store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quotes", sample), nil, http.StatusOK, &sampleQuotes)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quote-sources/%d", fresh, sampleQuotes[0].ID), nil, http.StatusNotFound, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quote-sources/%d", old, quote.ID), nil, http.StatusNotFound, nil)
}

func TestPastQuoteUsesOnlyNewerLibraryPrices(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	library := func(name string, price, cost int64) {
		tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "木作", Name: name, Unit: "坪", UnitPrice: price, UnitCost: cost}, http.StatusCreated, nil)
	}
	library("改過價的舊項目", 1000, 700)
	*tc.clock = tc.clock.Add(time.Hour)
	quote := tc.quotedCase("林宅", 30, with(item("木作", "平釘天花板", "坪", 30000, 3800), map[string]any{"unitCost": 2500}), item("木作", "改過價的舊項目", "坪", 1000, 1200), item("木作", "只在報價", "坪", 1000, 900))
	*tc.clock = tc.clock.Add(time.Hour)
	library("平釘天花板", 4200, 2900)

	var past store.PastQuote
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quote-sources/%d", tc.newCase("陳宅"), quote.ID), nil, http.StatusOK, &past)
	if past.AreaPing != 30 || len(past.Items) != 3 {
		t.Fatalf("past quote = %+v", past)
	}
	if got := past.Items[0]; got.UnitPrice != 4200 || got.UnitCost != 2900 || got.OldUnitPrice != 3800 {
		t.Errorf("newer library price not used: %+v", got)
	}
	if got := past.Items[1]; got.UnitPrice != 1200 || got.OldUnitPrice != 0 {
		t.Errorf("older library price replaced the quoted one: %+v", got)
	}
	if got := past.Items[2]; got.UnitPrice != 900 || got.OldUnitPrice != 0 {
		t.Errorf("item outside the library changed: %+v", got)
	}
}

func TestQuoteSourcesAreRankedBySimilarity(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	near := tc.quotedCase("28 坪", 28, item("木作", "天花板", "坪", 28000, 3800))
	*tc.clock = tc.clock.Add(time.Hour)
	far := tc.quotedCase("60 坪", 60, item("木作", "天花板", "坪", 60000, 3800))

	var fresh store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "新案", "areaPing": 30}, http.StatusCreated, &fresh)
	tc.startEstimate(fresh.ID)
	var sources []store.QuoteSource
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quote-sources", fresh.ID), nil, http.StatusOK, &sources)
	if len(sources) != 2 || sources[0].QuoteID != far.ID || sources[0].Rank != 2 || sources[1].QuoteID != near.ID || sources[1].Rank != 1 {
		t.Fatalf("sources = %+v", sources)
	}
}
