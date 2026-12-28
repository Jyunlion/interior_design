package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) carpentryLibrary() {
	tc.t.Helper()
	for _, input := range []store.CatalogInput{
		{Trade: "木作", Name: "平釘天花板", Unit: "坪", UnitPrice: 3800, UnitCost: 2500},
		{Trade: "木作", Name: "木作門片", Unit: "片", UnitPrice: 333, UnitCost: 200},
		{Trade: "木作", Name: "窗簾盒", Unit: "尺", UnitPrice: 600},
	} {
		tc.do(http.MethodPost, "/api/catalog", input, http.StatusCreated, nil)
	}
	tc.laterOn()
}

func (tc *testClient) adjustCatalog(input store.CatalogPriceAdjustInput) store.CatalogPriceAdjustResult {
	tc.t.Helper()
	var result store.CatalogPriceAdjustResult
	tc.do(http.MethodPost, "/api/catalog/price-adjust", input, http.StatusOK, &result)
	tc.laterOn()
	return result
}

func (tc *testClient) lastAdjustment() *store.CatalogAdjustment {
	tc.t.Helper()
	var last store.LastCatalogAdjustment
	tc.do(http.MethodGet, "/api/catalog/price-adjust", nil, http.StatusOK, &last)
	return last.Last
}

func (tc *testClient) undoAdjustment(id int64) store.UndoneCatalogAdjustment {
	tc.t.Helper()
	var undone store.UndoneCatalogAdjustment
	tc.do(http.MethodPost, fmt.Sprintf("/api/catalog/price-adjust/%d/undo", id), nil, http.StatusOK, &undone)
	tc.laterOn()
	return undone
}

func (tc *testClient) wantCatalogPrice(name string, price, cost int64) {
	tc.t.Helper()
	if got := tc.catalogPrices()[name]; got.UnitPrice != price || got.UnitCost != cost {
		tc.t.Errorf("%s has price %d and cost %d, want %d and %d", name, got.UnitPrice, got.UnitCost, price, cost)
	}
}

func TestCatalogPriceAdjustChangesOnlyTheTickedItems(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.carpentryLibrary()
	raise := store.CatalogPriceAdjustInput{Trades: []string{"木作"}, Mode: "percent", Value: 8, IncludeCost: true, KeepPrice: true}

	var preview store.CatalogPriceAdjustResult
	tc.do(http.MethodPost, "/api/catalog/price-adjust/preview", raise, http.StatusOK, &preview)
	if len(preview.Changes) != 2 || preview.NoCost != 1 {
		t.Fatalf("preview = %+v, want two costs to raise and one item without a cost", preview)
	}

	raise.ItemIDs = []int64{tc.catalogPrices()["平釘天花板"].ID}
	if applied := tc.adjustCatalog(raise); len(applied.Changes) != 1 {
		t.Fatalf("applied = %+v, want only the ticked item", applied)
	}
	tc.wantCatalogPrice("平釘天花板", 3800, 2700)
	tc.wantCatalogPrice("木作門片", 333, 200)

	raise.ItemIDs = []int64{}
	tc.do(http.MethodPost, "/api/catalog/price-adjust", raise, http.StatusBadRequest, nil)
}

func TestCatalogCostRaiseCanKeepTheMargin(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.carpentryLibrary()
	tc.adjustCatalog(store.CatalogPriceAdjustInput{Mode: "amount", Value: 200, IncludeCost: true, KeepMargin: true})
	tc.wantCatalogPrice("平釘天花板", 4110, 2700)
	tc.wantCatalogPrice("木作門片", 666, 400)
	tc.wantCatalogPrice("窗簾盒", 600, 0)
	tc.do(http.MethodPost, "/api/catalog/price-adjust", store.CatalogPriceAdjustInput{Mode: "percent", Value: 5, KeepMargin: true}, http.StatusBadRequest, nil)
}

func TestCatalogPriceAdjustCanBeUndone(t *testing.T) {
	t.Parallel()
	start := func(t *testing.T) *testClient {
		t.Parallel()
		tc := newTestClient(t)
		tc.login()
		tc.carpentryLibrary()
		return tc
	}
	costs := store.CatalogPriceAdjustInput{Mode: "percent", Value: 8, IncludeCost: true, KeepPrice: true}

	t.Run("it puts back exactly what it changed, once", func(t *testing.T) {
		tc := start(t)
		if last := tc.lastAdjustment(); last != nil {
			t.Fatalf("last = %+v before any adjustment", last)
		}
		tc.adjustCatalog(costs)
		last := tc.lastAdjustment()
		if last == nil || last.Items != 2 || !last.Costs || last.Prices {
			t.Fatalf("last = %+v, want two costs", last)
		}
		undone := tc.undoAdjustment(last.ID)
		if len(undone.Restored) != 2 || len(undone.Kept) != 0 || undone.Restored[0].OldCost != 2700 || undone.Restored[0].NewCost != 2500 {
			t.Errorf("undone = %+v", undone)
		}
		tc.wantCatalogPrice("平釘天花板", 3800, 2500)
		tc.wantCatalogPrice("木作門片", 333, 200)
		if last := tc.lastAdjustment(); last != nil {
			t.Errorf("an undone adjustment is still offered: %+v", last)
		}
		tc.do(http.MethodPost, fmt.Sprintf("/api/catalog/price-adjust/%d/undo", last.ID), nil, http.StatusConflict, nil)
		tc.do(http.MethodPost, "/api/catalog/price-adjust/999/undo", nil, http.StatusNotFound, nil)
		tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/catalog/price-adjust/%d/undo", last.ID), nil, http.StatusUnauthorized, nil)
	})

	t.Run("an item edited or deleted since keeps what it is now", func(t *testing.T) {
		tc := start(t)
		tc.adjustCatalog(store.CatalogPriceAdjustInput{Mode: "percent", Value: 10})
		known := tc.catalogPrices()
		door, ceiling := known["木作門片"], known["平釘天花板"]
		for _, price := range []int64{500, door.UnitPrice} {
			tc.do(http.MethodPut, fmt.Sprintf("/api/catalog/%d", door.ID), store.CatalogInput{Trade: "木作", Name: "木作門片", Unit: "片", UnitPrice: price, UnitCost: 200}, http.StatusOK, nil)
			tc.laterOn()
		}
		tc.do(http.MethodPut, fmt.Sprintf("/api/catalog/%d", ceiling.ID), store.CatalogInput{Trade: "木作", Name: "平釘天花板", Unit: "坪", UnitPrice: ceiling.UnitPrice, UnitCost: 2800}, http.StatusOK, nil)
		tc.do(http.MethodDelete, fmt.Sprintf("/api/catalog/%d", known["窗簾盒"].ID), nil, http.StatusNoContent, nil)
		undone := tc.undoAdjustment(tc.lastAdjustment().ID)
		slices.Sort(undone.Kept)
		if len(undone.Restored) != 0 || !slices.Equal(undone.Kept, []string{"平釘天花板", "木作門片", "窗簾盒"}) {
			t.Errorf("undone = %+v, want everything kept", undone)
		}
		tc.wantCatalogPrice("木作門片", door.UnitPrice, 200)
		tc.wantCatalogPrice("平釘天花板", ceiling.UnitPrice, 2800)
	})

	t.Run("renaming an item does not stop the undo", func(t *testing.T) {
		tc := start(t)
		tc.adjustCatalog(costs)
		ceiling := tc.catalogPrices()["平釘天花板"]
		tc.do(http.MethodPut, fmt.Sprintf("/api/catalog/%d", ceiling.ID), store.CatalogInput{Trade: "木作", Name: "平釘矽酸鈣板天花", Unit: "坪", UnitPrice: 3800, UnitCost: ceiling.UnitCost}, http.StatusOK, nil)
		tc.undoAdjustment(tc.lastAdjustment().ID)
		tc.wantCatalogPrice("平釘矽酸鈣板天花", 3800, 2500)
	})

	t.Run("the one before can be undone next", func(t *testing.T) {
		tc := start(t)
		tc.adjustCatalog(costs)
		tc.adjustCatalog(store.CatalogPriceAdjustInput{Mode: "amount", Value: 100})
		tc.undoAdjustment(tc.lastAdjustment().ID)
		tc.wantCatalogPrice("平釘天花板", 3800, 2700)
		tc.undoAdjustment(tc.lastAdjustment().ID)
		tc.wantCatalogPrice("平釘天花板", 3800, 2500)
	})

	t.Run("a draft priced before the adjustment teaches again after the undo", func(t *testing.T) {
		tc := start(t)
		tc.tilesInCatalog(5000, 3000)
		draft := tc.draftQuoteVersion(tc.newCase("林宅"), tilesAt(5200, 3100))
		tc.laterOn()
		tc.adjustCatalog(store.CatalogPriceAdjustInput{Trades: []string{"泥作"}, Mode: "percent", Value: 10})
		tc.undoAdjustment(tc.lastAdjustment().ID)
		tc.sendQuoteNow(draft.ID)
		tc.wantTiles(5200, 3100)
	})

	t.Run("it is no longer offered after a week", func(t *testing.T) {
		tc := start(t)
		tc.adjustCatalog(costs)
		*tc.clock = tc.clock.Add(8 * 24 * time.Hour)
		tc.login()
		if last := tc.lastAdjustment(); last != nil {
			t.Errorf("last = %+v", last)
		}
	})
}
