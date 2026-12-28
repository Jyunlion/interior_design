package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) laterOn() {
	tc.t.Helper()
	*tc.clock = tc.clock.Add(time.Hour)
}

func tilesAt(price, cost int64) map[string]any {
	line := tilesByArea(cost)
	line["unitPrice"] = price
	return line
}

func (tc *testClient) tilesInCatalog(price, cost int64) {
	tc.t.Helper()
	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "泥作", Name: "浴室貼磚", Unit: "坪", UnitPrice: price, UnitCost: cost}, http.StatusCreated, nil)
	tc.laterOn()
}

func (tc *testClient) saveQuoteItems(quoteID int64, items ...map[string]any) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quoteID), map[string]any{"items": items}, http.StatusOK, nil)
	tc.laterOn()
}

func (tc *testClient) sendQuoteNow(quoteID int64) {
	tc.t.Helper()
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quoteID), nil, http.StatusOK, nil)
	tc.laterOn()
}

func (tc *testClient) wantTiles(price, cost int64) {
	tc.t.Helper()
	if known := tc.catalogPrices()["浴室貼磚"]; known.UnitPrice != price || known.UnitCost != cost {
		tc.t.Errorf("the library has price %d and cost %d, want %d and %d", known.UnitPrice, known.UnitCost, price, cost)
	}
}

func TestSendingTeachesTheLibraryOnlyPricesNewerThanItsOwn(t *testing.T) {
	t.Parallel()
	start := func(t *testing.T) *testClient {
		t.Parallel()
		tc := newTestClient(t)
		tc.login()
		tc.tilesInCatalog(5000, 3000)
		return tc
	}
	draftOf := func(tc *testClient, items ...map[string]any) int64 {
		draft := tc.draftQuoteVersion(tc.newCase("林宅"), items...)
		tc.laterOn()
		return draft.ID
	}
	raise := func(tc *testClient, price, cost int64) {
		tc.raiseTiles(price, cost)
		tc.laterOn()
	}

	t.Run("a draft older than the raise keeps the new price", func(t *testing.T) {
		tc := start(t)
		draft := draftOf(tc, tilesAt(5000, 3000))
		raise(tc, 5500, 3400)
		tc.saveQuoteItems(draft, tilesAt(5000, 3000), marginItem("木作", "衣櫃", 1000, 100000, 60000))
		tc.sendQuoteNow(draft)
		tc.wantTiles(5500, 3400)
		known := tc.catalogPrices()
		if known["浴室貼磚"].UseCount != 1 || known["浴室貼磚"].LastUsedAt == nil {
			t.Errorf("sending must still count as a use: %+v", known["浴室貼磚"])
		}
		if known["衣櫃"].UnitPrice != 100000 || known["衣櫃"].UnitCost != 60000 {
			t.Errorf("an item the library does not know was not learned: %+v", known["衣櫃"])
		}
	})

	t.Run("a price typed before the raise is also older", func(t *testing.T) {
		tc := start(t)
		draft := draftOf(tc, tilesAt(4800, 2900))
		raise(tc, 5500, 3400)
		tc.sendQuoteNow(draft)
		tc.wantTiles(5500, 3400)
	})

	t.Run("a draft started after the raise teaches what was typed", func(t *testing.T) {
		tc := start(t)
		raise(tc, 5500, 3400)
		tc.sendQuoteNow(draftOf(tc, tilesAt(5800, 3500)))
		tc.wantTiles(5800, 3500)
	})

	t.Run("a line edited after the raise teaches only what was changed", func(t *testing.T) {
		tc := start(t)
		draft := draftOf(tc, tilesAt(5000, 3000))
		raise(tc, 5500, 3400)
		tc.saveQuoteItems(draft, tilesAt(5800, 3000))
		tc.sendQuoteNow(draft)
		tc.wantTiles(5800, 3400)
	})

	t.Run("an edit that leaves the price alone does not make it new", func(t *testing.T) {
		tc := start(t)
		draft := draftOf(tc, tilesAt(5000, 3000))
		raise(tc, 5500, 3400)
		more := tilesAt(5000, 3000)
		more["quantityMilli"], more["note"], more["space"] = 12000, "含防水", "主浴"
		tc.saveQuoteItems(draft, more)
		tc.sendQuoteNow(draft)
		tc.wantTiles(5500, 3400)
	})

	t.Run("an unpriced library item takes any price", func(t *testing.T) {
		tc := start(t)
		draft := draftOf(tc, tilesAt(5000, 3000))
		raise(tc, 0, 0)
		tc.sendQuoteNow(draft)
		tc.wantTiles(5000, 3000)
	})

	t.Run("saving the library item without a new price does not make its price newer", func(t *testing.T) {
		tc := start(t)
		draft := draftOf(tc, tilesAt(5200, 3100))
		raise(tc, 5000, 3000)
		tc.sendQuoteNow(draft)
		tc.wantTiles(5200, 3100)
	})

	t.Run("a batch raise of the cost alone protects only the cost", func(t *testing.T) {
		tc := start(t)
		draft := draftOf(tc, tilesAt(5200, 3000))
		tc.do(http.MethodPost, "/api/catalog/price-adjust", store.CatalogPriceAdjustInput{Trades: []string{"泥作"}, Mode: "percent", Value: 10, IncludeCost: true, KeepPrice: true}, http.StatusOK, nil)
		tc.laterOn()
		tc.sendQuoteNow(draft)
		tc.wantTiles(5200, 3300)
	})

	t.Run("the newest decision wins whichever quote is sent first", func(t *testing.T) {
		tc := start(t)
		older, newer := draftOf(tc, tilesAt(5200, 3000)), draftOf(tc, tilesAt(5300, 3000))
		tc.sendQuoteNow(older)
		tc.wantTiles(5200, 3000)
		tc.sendQuoteNow(newer)
		tc.wantTiles(5300, 3000)

		older, newer = draftOf(tc, tilesAt(5400, 3000)), draftOf(tc, tilesAt(5600, 3000))
		tc.sendQuoteNow(newer)
		tc.sendQuoteNow(older)
		tc.wantTiles(5600, 3000)
	})
}

func TestOldPricesStayOldWhenAQuoteIsCopied(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.tilesInCatalog(5000, 3000)
	lin, wang := tc.newCase("林宅"), tc.newCase("王宅")
	first := tc.draftQuoteVersion(lin, tilesAt(5000, 3000))
	tc.laterOn()
	tc.sendQuoteNow(first.ID)
	tc.raiseTiles(5500, 3400)
	tc.laterOn()

	var next, copied store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/next-version", first.ID), nil, http.StatusCreated, &next)
	tc.laterOn()
	tc.sendQuoteNow(next.ID)
	tc.wantTiles(5500, 3400)

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", wang), map[string]any{"copyFromQuoteId": next.ID}, http.StatusCreated, &copied)
	tc.laterOn()
	tc.sendQuoteNow(copied.ID)
	tc.wantTiles(5500, 3400)
}

func TestUndoingAPriceUpdateDoesNotTeachTheOldPrice(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.tilesInCatalog(5000, 3000)
	draft := tc.draftQuoteVersion(tc.newCase("林宅"), tilesAt(5000, 3000))
	tc.laterOn()
	before := tc.raiseTiles(5500, 3400)
	tc.laterOn()
	quote := tc.checkPrices(before).Open[0]
	tc.reprice(repriceOf(quote, false))
	tc.laterOn()
	tc.reprice(repriceOf(quote, true))
	tc.laterOn()
	tc.sendQuoteNow(draft.ID)
	tc.wantTiles(5500, 3400)
}

func TestChangeOrdersAtTheContractPriceDoNotTeachIt(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.tilesInCatalog(5000, 3000)
	caseID := tc.newCase("林宅")
	tc.confirmedQuoteVersion(caseID, tilesAt(5000, 3000))
	tc.laterOn()
	tc.raiseTiles(5500, 3400)
	tc.laterOn()
	send := func(line map[string]any) {
		var order store.ChangeOrder
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{"title": "追加貼磚", "items": []map[string]any{line}}, http.StatusCreated, &order)
		tc.laterOn()
		tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, nil)
		tc.laterOn()
	}
	send(tilesAt(5000, 3000))
	tc.wantTiles(5500, 3400)
	send(tilesAt(5700, 3600))
	tc.wantTiles(5700, 3600)
}
