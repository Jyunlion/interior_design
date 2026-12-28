package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func loweredTiles(price, usual, cost int64) map[string]any {
	line := tilesAt(price, cost)
	line["usualPrice"] = usual
	return line
}

func withGuessedCost(line map[string]any, usual int64) map[string]any {
	line["usualCost"] = usual
	return line
}

func (tc *testClient) limitCase(caseID, limit int64) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/client-limit", caseID), store.ClientLimitInput{Limit: limit}, http.StatusOK, nil)
}

func (tc *testClient) signLowered(caseID int64, lines ...map[string]any) store.Quote {
	tc.t.Helper()
	draft := tc.draftQuoteVersion(caseID, lines...)
	var sent store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", draft.ID), nil, http.StatusOK, &sent)
	tc.confirmQuoteLink(sent.ShareToken, http.StatusOK)
	tc.laterOn()
	return sent
}

func TestAPriceLoweredForOneClientStaysOutOfTheLibrary(t *testing.T) {
	t.Parallel()
	start := func(t *testing.T) (*testClient, int64) {
		t.Parallel()
		tc := newTestClient(t)
		tc.login()
		tc.tilesInCatalog(5000, 3000)
		return tc, tc.newCase("殺價的客人")
	}

	t.Run("the library keeps its price", func(t *testing.T) {
		tc, caseID := start(t)
		quote := tc.signLowered(caseID, loweredTiles(4500, 5000, 3000))
		tc.wantTiles(5000, 3000)
		if quote.Items[0].UnitPrice != 4500 || quote.Items[0].UsualPrice != 5000 {
			t.Errorf("signed line = %+v", quote.Items[0])
		}
	})

	t.Run("the price typed before the cut is learned", func(t *testing.T) {
		tc, caseID := start(t)
		draft := tc.draftQuoteVersion(caseID, tilesAt(5800, 3500))
		tc.laterOn()
		tc.saveQuoteItems(draft.ID, loweredTiles(5220, 5800, 3500))
		tc.sendQuoteNow(draft.ID)
		tc.wantTiles(5800, 3500)
	})

	t.Run("a price from before the library was raised is not", func(t *testing.T) {
		tc, caseID := start(t)
		draft := tc.draftQuoteVersion(caseID, tilesAt(5000, 3000))
		tc.laterOn()
		tc.raiseTiles(5500, 3400)
		tc.laterOn()
		tc.saveQuoteItems(draft.ID, loweredTiles(4500, 5000, 3000))
		tc.sendQuoteNow(draft.ID)
		tc.wantTiles(5500, 3400)
	})

	t.Run("an item new to the library enters at the usual price", func(t *testing.T) {
		tc, caseID := start(t)
		wardrobe := marginItem("木作", "衣櫃", 1000, 90000, 60000)
		wardrobe["usualPrice"] = 100000
		tc.signLowered(caseID, wardrobe)
		if known := tc.catalogPrices()["衣櫃"]; known.UnitPrice != 100000 || known.UnitCost != 60000 {
			t.Errorf("learned %+v", known)
		}
	})

	t.Run("a guessed cost is not learned", func(t *testing.T) {
		tc, caseID := start(t)
		quote := tc.signLowered(caseID, withGuessedCost(loweredTiles(4500, 5000, 2700), 3000))
		tc.wantTiles(5000, 3000)
		if quote.Items[0].UnitCost != 2700 || quote.Items[0].UsualCost != 3000 {
			t.Errorf("signed line = %+v", quote.Items[0])
		}
	})

	t.Run("a cost that was typed is learned", func(t *testing.T) {
		tc, caseID := start(t)
		tc.signLowered(caseID, loweredTiles(4500, 5000, 2800))
		tc.wantTiles(5000, 2800)
	})

	t.Run("an item new to the library enters with the cost it was guessed from", func(t *testing.T) {
		tc, caseID := start(t)
		wardrobe := marginItem("木作", "衣櫃", 1000, 90000, 54000)
		wardrobe["usualPrice"], wardrobe["usualCost"] = 100000, 60000
		tc.signLowered(caseID, wardrobe)
		if known := tc.catalogPrices()["衣櫃"]; known.UnitPrice != 100000 || known.UnitCost != 60000 {
			t.Errorf("learned %+v", known)
		}
	})

	t.Run("a cheaper price is for this client, its cost is learned", func(t *testing.T) {
		tc, caseID := start(t)
		tc.signLowered(caseID, tilesAt(4500, 2900))
		tc.wantTiles(5000, 2900)
	})

	t.Run("a higher price is learned", func(t *testing.T) {
		tc, caseID := start(t)
		tc.signLowered(caseID, tilesAt(5600, 3200))
		tc.wantTiles(5600, 3200)
	})

	t.Run("a cheaper price first typed on a change order", func(t *testing.T) {
		tc, caseID := start(t)
		tc.signLowered(caseID, tilesAt(5000, 3000))
		var order store.ChangeOrder
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{"title": "多貼一間", "reason": "業主加做", "items": []map[string]any{tilesAt(4200, 3000)}}, http.StatusCreated, &order)
		tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, nil)
		tc.wantTiles(5000, 3000)
	})

	t.Run("a price put back to the usual one or higher is ordinary again", func(t *testing.T) {
		tc, caseID := start(t)
		if quote := tc.signLowered(caseID, loweredTiles(5200, 5000, 3000)); quote.Items[0].UsualPrice != 0 {
			t.Errorf("signed line = %+v", quote.Items[0])
		}
		tc.wantTiles(5200, 3000)
	})

	t.Run("later versions keep it, also from a device that does not know about it", func(t *testing.T) {
		tc, caseID := start(t)
		draft := tc.draftQuoteVersion(caseID, withGuessedCost(loweredTiles(4500, 5000, 2700), 3000))
		tc.sendQuoteNow(draft.ID)
		var next store.Quote
		tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/next-version", draft.ID), nil, http.StatusCreated, &next)
		if next.Items[0].UsualPrice != 5000 {
			t.Errorf("next version = %+v", next.Items[0])
		}
		more := tilesAt(4500, 2700)
		more["quantityMilli"] = 12000
		tc.saveQuoteItems(next.ID, more)
		tc.sendQuoteNow(next.ID)
		tc.wantTiles(5000, 3000)
	})

	t.Run("a change order of the same case at the same price", func(t *testing.T) {
		tc, caseID := start(t)
		tc.signLowered(caseID, loweredTiles(4500, 5000, 3000))
		var order store.ChangeOrder
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{"title": "多貼一間", "reason": "業主加做", "items": []map[string]any{tilesAt(4500, 3000)}}, http.StatusCreated, &order)
		if order.Items[0].UsualPrice != 5000 {
			t.Errorf("change order line = %+v", order.Items[0])
		}
		tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, nil)
		tc.wantTiles(5000, 3000)
	})
}

func TestACutMadeByHandToFitTheBudgetStaysOutOfTheLibrary(t *testing.T) {
	t.Parallel()
	for _, cut := range []struct {
		name         string
		limit        int64
		before       int64
		learned      int64
		usual        int64
		otherProduct bool
	}{
		{name: "over the client's limit", limit: 45000, before: 5000, learned: 5000, usual: 5000},
		{name: "within the limit", limit: 60000, before: 5000, learned: 5000},
		{name: "no limit known", before: 5000, learned: 5000},
		{name: "correcting a price that never was the library's", limit: 45000, before: 50000, learned: 5000},
		{name: "another brand is another product", limit: 45000, before: 5000, learned: 5000, otherProduct: true},
	} {
		t.Run(cut.name, func(t *testing.T) {
			t.Parallel()
			tc := newTestClient(t)
			tc.login()
			tc.tilesInCatalog(5000, 3000)
			caseID := tc.newCase("最多四萬五")
			if cut.limit > 0 {
				tc.limitCase(caseID, cut.limit)
			}
			draft := tc.draftQuoteVersion(caseID, tilesAt(cut.before, 3000))
			tc.laterOn()
			lowered := tilesAt(4500, 3000)
			if cut.otherProduct {
				lowered["brandModel"] = "國產 60x60"
			}
			var saved store.Quote
			tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", draft.ID), map[string]any{"items": []map[string]any{lowered}}, http.StatusOK, &saved)
			if saved.Items[0].UsualPrice != cut.usual {
				t.Errorf("usual price = %d, want %d", saved.Items[0].UsualPrice, cut.usual)
			}
			tc.sendQuoteNow(draft.ID)
			var items []store.CatalogItem
			tc.do(http.MethodGet, "/api/catalog?q=", nil, http.StatusOK, &items)
			for _, known := range items {
				want := cut.learned
				if known.BrandModel != "" {
					want = 4500
				}
				if known.UnitPrice != want {
					t.Errorf("library = %+v, want %d", known, want)
				}
			}
		})
	}
}

func TestALoweredPriceIsReusedAtTheUsualPrice(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.tilesInCatalog(5000, 3000)
	signed := tc.signLowered(tc.newCase("殺價的客人"), withGuessedCost(loweredTiles(4500, 5000, 2700), 3000))
	next := tc.newCase("下一位客人")

	var past store.PastQuote
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quote-sources/%d", next, signed.ID), nil, http.StatusOK, &past)
	if line := past.Items[0]; line.UnitPrice != 5000 || line.LoweredPrice != 4500 || line.UnitCost != 3000 || line.UsualPrice != 0 || line.UsualCost != 0 || line.OldUnitPrice != 0 {
		t.Errorf("copied line = %+v", line)
	}
	tc.raiseTiles(5500, 3400)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quote-sources/%d", next, signed.ID), nil, http.StatusOK, &past)
	if line := past.Items[0]; line.UnitPrice != 5500 || line.LoweredPrice != 4500 || line.UnitCost != 3400 {
		t.Errorf("copied line after a raise = %+v", line)
	}

	var copied store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", next), map[string]any{"copyFromQuoteId": signed.ID}, http.StatusCreated, &copied)
	if line := copied.Items[0]; line.UnitPrice != 5000 || line.UsualPrice != 0 || copied.Total != 50000 {
		t.Errorf("whole copy = %+v, total %d", line, copied.Total)
	}

	var bundle store.QuoteBundle
	tc.do(http.MethodPost, "/api/quote-bundles", map[string]any{"name": "浴室", "items": []map[string]any{loweredTiles(4500, 5000, 3000)}}, http.StatusCreated, &bundle)
	if line := bundle.Items[0]; line.UnitPrice != 5000 || line.UsualPrice != 0 {
		t.Errorf("bundle line = %+v", line)
	}
}

func TestAPriceRiseShowsLoweredPricesAndCanBeUndone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.tilesInCatalog(5000, 3000)
	draft := tc.draftQuoteVersion(tc.newCase("殺價的客人"), loweredTiles(4500, 5000, 3000))
	tc.laterOn()
	check := tc.checkPrices(tc.raiseTiles(5500, 3000))
	tc.laterOn()
	line := check.Open[0].Lines[0]
	if !line.OwnPrice || line.UsualPrice != 5000 || line.NewPrice != 5500 {
		t.Fatalf("line = %+v", line)
	}
	update := store.RepriceLine{Position: 0, Name: line.Name, Price: 4500, NewPrice: 5500, Cost: 3000, NewCost: 3000}
	undo := store.RepriceLine{Position: 0, Name: line.Name, Price: 5500, NewPrice: 4500, Cost: 3000, NewCost: 3000}
	for _, step := range []store.RepriceLine{update, undo} {
		tc.do(http.MethodPost, "/api/catalog/price-check/quotes", store.RepriceQuotesInput{Quotes: []store.RepriceQuote{{QuoteID: draft.ID, Lines: []store.RepriceLine{step}}}}, http.StatusOK, nil)
		tc.laterOn()
	}
	tc.sendQuoteNow(draft.ID)
	tc.wantTiles(5500, 3000)
}
