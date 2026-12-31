package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) catalogPrices() map[string]store.CatalogItem {
	tc.t.Helper()
	var items []store.CatalogItem
	tc.do(http.MethodGet, "/api/catalog?q=", nil, http.StatusOK, &items)
	byName := map[string]store.CatalogItem{}
	for _, item := range items {
		byName[item.Name] = item
	}
	return byName
}

func TestCatalogPriceAdjustPreviewsThenAppliesByTrade(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	for _, input := range []store.CatalogInput{
		{Trade: "木作", Name: "平釘天花板", Unit: "坪", UnitPrice: 3800, UnitCost: 2500},
		{Trade: "木作", Name: "木作門片", Unit: "片", UnitPrice: 333},
		{Trade: "油漆", Name: "全室乳膠漆", Unit: "坪", UnitPrice: 1200, UnitCost: 700},
		{Trade: "泥作", Name: "未定價泥作", Unit: "坪"},
	} {
		tc.do(http.MethodPost, "/api/catalog", input, http.StatusCreated, nil)
	}

	var preview store.CatalogPriceAdjustResult
	tc.do(http.MethodPost, "/api/catalog/price-adjust/preview", store.CatalogPriceAdjustInput{Trades: []string{"木作"}, Mode: "percent", Value: 5, IncludeCost: true}, http.StatusOK, &preview)
	if len(preview.Trades) != 2 || preview.Trades[0] != "木作" || preview.Trades[1] != "油漆" {
		t.Fatalf("trades = %v, want priced trades only", preview.Trades)
	}
	if len(preview.Changes) != 2 {
		t.Fatalf("changes = %+v, want the two 木作 items", preview.Changes)
	}
	if prices := tc.catalogPrices(); prices["平釘天花板"].UnitPrice != 3800 {
		t.Fatalf("preview changed the catalog: %+v", prices["平釘天花板"])
	}

	var applied store.CatalogPriceAdjustResult
	tc.do(http.MethodPost, "/api/catalog/price-adjust", store.CatalogPriceAdjustInput{Trades: []string{"木作"}, Mode: "percent", Value: 5, IncludeCost: true}, http.StatusOK, &applied)
	prices := tc.catalogPrices()
	if got := prices["平釘天花板"]; got.UnitPrice != 3990 || got.UnitCost != 2630 {
		t.Fatalf("ceiling = %+v, want 3990 / 2630", got)
	}
	if got := prices["木作門片"]; got.UnitPrice != 350 || got.UnitCost != 0 {
		t.Fatalf("door = %+v, want 350 and no cost", got)
	}
	if got := prices["全室乳膠漆"]; got.UnitPrice != 1200 || got.UnitCost != 700 {
		t.Fatalf("other trade changed: %+v", got)
	}
	if got := prices["未定價泥作"]; got.UnitPrice != 0 {
		t.Fatalf("unpriced item got a price: %+v", got)
	}

	tc.do(http.MethodPost, "/api/catalog/price-adjust", store.CatalogPriceAdjustInput{Mode: "amount", Value: -1000}, http.StatusOK, &applied)
	if applied.Clamped != 1 || len(applied.Changes) != 3 {
		t.Fatalf("all-trade amount result = %+v, want 3 changes with 1 clamped", applied)
	}
	prices = tc.catalogPrices()
	if prices["木作門片"].UnitPrice != 0 || prices["平釘天花板"].UnitPrice != 2990 || prices["全室乳膠漆"].UnitPrice != 200 || prices["平釘天花板"].UnitCost != 2630 {
		t.Fatalf("after amount = %+v", prices)
	}

	tc.do(http.MethodPost, "/api/catalog/price-adjust", store.CatalogPriceAdjustInput{Mode: "percent", Value: 101}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/catalog/price-adjust", store.CatalogPriceAdjustInput{Mode: "amount", Value: 0}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/catalog/price-adjust", store.CatalogPriceAdjustInput{Trades: []string{"泥作"}, Mode: "percent", Value: 10}, http.StatusBadRequest, nil)
	tc.anonymous().do(http.MethodPost, "/api/catalog/price-adjust", store.CatalogPriceAdjustInput{Mode: "percent", Value: 10}, http.StatusUnauthorized, nil)
}

func TestCatalogPriceAdjustLeavesQuotesAndChangeOrdersAlone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(5000)
	order := tc.approvedChangeOrder(caseID, "加做層板", 1000, 2000)
	var quotes []store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusOK, &quotes)
	if len(quotes) != 1 {
		t.Fatalf("quotes = %+v", quotes)
	}

	tc.do(http.MethodPost, "/api/catalog/price-adjust", store.CatalogPriceAdjustInput{Mode: "percent", Value: 100, IncludeCost: true}, http.StatusOK, nil)
	if got := tc.catalogPrices()["全室配線"].UnitPrice; got != 10000 {
		t.Fatalf("learned catalog price = %d, want 10000", got)
	}

	var quote store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", quotes[0].ID), nil, http.StatusOK, &quote)
	if quote.Items[0].UnitPrice != 5000 || quote.Total != 5000 {
		t.Fatalf("confirmed quote changed: %+v", quote)
	}
	var reloaded store.ChangeOrder
	tc.do(http.MethodGet, fmt.Sprintf("/api/change-orders/%d", order.ID), nil, http.StatusOK, &reloaded)
	if reloaded.Items[0].UnitPrice != 2000 {
		t.Fatalf("signed change order changed: %+v", reloaded.Items)
	}
}

func TestResentCatalogPriceAdjustIsAppliedOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var item store.CatalogItem
	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "木作", Name: "平釘天花板", Unit: "坪", UnitPrice: 1000, UnitCost: 500}, http.StatusCreated, &item)
	input := store.CatalogPriceAdjustInput{Mode: "percent", Value: 10, ItemIDs: []int64{item.ID}, Seen: []store.PriceCheckItem{{ID: item.ID, Price: 1000, Cost: 500}}}
	tc.do(http.MethodPost, "/api/catalog/price-adjust", input, http.StatusOK, nil)
	var refused struct {
		Error   string `json:"error"`
		Message string `json:"message"`
	}
	tc.do(http.MethodPost, "/api/catalog/price-adjust", input, http.StatusConflict, &refused)
	if refused.Error != "content_changed" || refused.Message != "項目庫的價錢剛改過，請看過新的數字再調" {
		t.Fatalf("refused = %+v", refused)
	}
	if got := tc.catalogPrices()["平釘天花板"].UnitPrice; got != 1100 {
		t.Fatalf("price = %d, want one rise", got)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/catalog/%d", item.ID), nil, http.StatusNoContent, nil)
	input.Seen[0].Price = 1100
	tc.do(http.MethodPost, "/api/catalog/price-adjust", input, http.StatusConflict, nil)
}

func TestCatalogPriceAdjustFromAnOldPageStillWorks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "木作", Name: "平釘天花板", Unit: "坪", UnitPrice: 1000}, http.StatusCreated, nil)
	tc.do(http.MethodPost, "/api/catalog/price-adjust", map[string]any{"trades": []string{}, "mode": "percent", "value": 10}, http.StatusOK, nil)
	if got := tc.catalogPrices()["平釘天花板"].UnitPrice; got != 1100 {
		t.Fatalf("price = %d", got)
	}
}
