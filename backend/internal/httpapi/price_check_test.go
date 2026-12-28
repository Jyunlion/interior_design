package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) raiseTiles(price, cost int64) store.PriceCheckInput {
	tc.t.Helper()
	before := tc.catalogPrices()["浴室貼磚"]
	input := store.CatalogInput{Trade: before.Trade, Name: before.Name, Unit: before.Unit, UnitPrice: price, UnitCost: cost}
	tc.do(http.MethodPut, fmt.Sprintf("/api/catalog/%d", before.ID), input, http.StatusOK, nil)
	return store.PriceCheckInput{Items: []store.PriceCheckItem{{ID: before.ID, Price: before.UnitPrice, Cost: before.UnitCost}}}
}

func (tc *testClient) checkPrices(input store.PriceCheckInput) store.PriceCheck {
	tc.t.Helper()
	var check store.PriceCheck
	tc.do(http.MethodPost, "/api/catalog/price-check", input, http.StatusOK, &check)
	return check
}

func (tc *testClient) quoteOf(id int64) store.Quote {
	tc.t.Helper()
	var quote store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", id), nil, http.StatusOK, &quote)
	return quote
}

func repriceOf(quote store.OpenQuotePrices, back bool) store.RepriceQuote {
	lines := []store.RepriceLine{}
	for _, line := range quote.Lines {
		moved := store.RepriceLine{Position: line.Position, Name: line.Name, Price: line.Price, NewPrice: line.NewPrice, Cost: line.Cost, NewCost: line.NewCost}
		if back {
			moved.Price, moved.NewPrice, moved.Cost, moved.NewCost = moved.NewPrice, moved.Price, moved.NewCost, moved.Cost
		}
		lines = append(lines, moved)
	}
	return store.RepriceQuote{QuoteID: quote.QuoteID, Lines: lines}
}

func (tc *testClient) reprice(quotes ...store.RepriceQuote) store.RepricedQuotes {
	tc.t.Helper()
	var result store.RepricedQuotes
	tc.do(http.MethodPost, "/api/catalog/price-check/quotes", store.RepriceQuotesInput{Quotes: quotes}, http.StatusOK, &result)
	return result
}

func TestRaisedPricesFindUnsignedQuotesAndUpdateDrafts(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	signedCase := tc.taxedCase(tilesByArea(3000), marginItem("木作", "衣櫃", 1000, 100000, 60000))
	tc.setMilestones(signedCase, 157500)
	draftCase, sentCase := tc.newCase("還在報的案子"), tc.newCase("等業主簽的案子")
	typed := tilesByArea(3000)
	typed["unitPrice"], typed["space"], typed["note"] = 5200, "主浴", "含防水"
	draft := tc.draftQuoteVersion(draftCase, marginItem("木作", "衣櫃", 1000, 100000, 60000), tilesByArea(3000), typed)
	tc.setMilestones(draftCase, draft.Total/2, draft.Total-draft.Total/2)
	sent := tc.draftQuoteVersion(sentCase, tilesByArea(3000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", sent.ID), nil, http.StatusOK, nil)
	signedBefore, sentBefore := tc.read(fmt.Sprintf("/api/cases/%d/quotes", signedCase)), tc.read(fmt.Sprintf("/api/quotes/%d", sent.ID))

	before := tc.raiseTiles(5500, 3400)
	check := tc.checkPrices(before)
	if len(check.Items) != 1 || check.Items[0].OldPrice != 5000 || check.Items[0].NewPrice != 5500 || check.Items[0].NewCost != 3400 || check.TargetPercent != store.DefaultTargetMarginPercent {
		t.Fatalf("items = %+v, target %d", check.Items, check.TargetPercent)
	}
	if len(check.Open) != 2 || len(check.Signed) != 1 {
		t.Fatalf("check = %+v", check)
	}
	if impact := check.Signed[0]; impact.CaseID != signedCase || impact.Profit != 60000 || impact.ProfitAfter != 56000 || impact.Revenue != 150000 {
		t.Errorf("signed impact = %+v", impact)
	}
	at := slices.IndexFunc(check.Open, func(quote store.OpenQuotePrices) bool { return quote.QuoteID == draft.ID })
	found := check.Open[at]
	if found.CaseName != "還在報的案子" || found.Margin != (domain.QuoteMargin{Revenue: 202000, Cost: 120000}) || len(found.Lines) != 2 {
		t.Fatalf("draft = %+v", found)
	}
	if found.Lines[0].OwnPrice || !found.Lines[1].OwnPrice || found.Lines[1].Position != 2 || check.Open[1-at].Status != store.QuoteSent {
		t.Fatalf("lines = %+v", found.Lines)
	}

	followed := found
	followed.Lines = found.Lines[:1]
	result := tc.reprice(repriceOf(followed, false), repriceOf(check.Open[1-at], false), store.RepriceQuote{QuoteID: 999999})
	if !slices.Equal(result.Updated, []int64{draft.ID}) || !slices.Equal(result.Skipped, []int64{sent.ID, 999999}) {
		t.Fatalf("result = %+v", result)
	}
	updated := tc.quoteOf(draft.ID)
	if updated.Items[1].UnitPrice != 5500 || updated.Items[1].UnitCost != 3400 || updated.Items[2].UnitPrice != 5200 || updated.Items[2].Space != "主浴" || updated.Items[2].Note != "含防水" || updated.Total != draft.Total+5000 {
		t.Fatalf("updated = %+v", updated)
	}
	if planned := tc.milestones(draftCase); planned[0].Amount+planned[1].Amount != updated.Total {
		t.Errorf("the installments do not follow the new total: %+v", planned)
	}
	if tc.read(fmt.Sprintf("/api/cases/%d/quotes", signedCase)) != signedBefore || tc.read(fmt.Sprintf("/api/quotes/%d", sent.ID)) != sentBefore {
		t.Error("a sent or signed quote changed")
	}
	if again := tc.reprice(repriceOf(followed, false)); len(again.Updated) != 0 {
		t.Errorf("an old page updated the draft twice: %+v", again)
	}

	if undone := tc.reprice(repriceOf(followed, true)); len(undone.Updated) != 1 {
		t.Fatalf("undo = %+v", undone)
	}
	restored, _ := json.Marshal(tc.quoteOf(draft.ID).Items)
	if original, _ := json.Marshal(draft.Items); string(restored) != string(original) || tc.quoteOf(draft.ID).Total != draft.Total {
		t.Errorf("restored = %s, want %s", restored, original)
	}
}

func TestPriceCheckIgnoresWhatDidNotMove(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.taxedCase(tilesByArea(3000))
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-12-01", AgreedPay: agreedPay(30000)})
	closed := tc.newCase("不做了")
	tc.draftQuoteVersion(closed, tilesByArea(3000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", closed), nil, http.StatusOK, nil)
	before := tc.raiseTiles(5000, 3400)
	if check := tc.checkPrices(before); len(check.Items) != 1 || len(check.Open) != 0 || len(check.Signed) != 0 {
		t.Errorf("an archived case and an agreed crew are not affected: %+v", check)
	}
	tc.raiseTiles(5000, 3000)
	if check := tc.checkPrices(before); len(check.Items) != 0 {
		t.Errorf("nothing changed after going back: %+v", check)
	}
}

func TestRepriceRejectsWhatWouldBreakAQuote(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	draft := tc.draftQuoteVersion(tc.newCase("折很多"), tilesByArea(3000))
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", draft.ID), map[string]any{"items": []map[string]any{tilesByArea(3000)}, "discount": 40000}, http.StatusOK, nil)
	line := store.RepriceLine{Name: "浴室貼磚", Price: 5000, NewPrice: 3000, Cost: 3000, NewCost: 3000}
	if result := tc.reprice(store.RepriceQuote{QuoteID: draft.ID, Lines: []store.RepriceLine{line}}); len(result.Skipped) != 1 {
		t.Errorf("the discount is larger than the subtotal: %+v", result)
	}
	line.NewPrice = -1
	tc.do(http.MethodPost, "/api/catalog/price-check/quotes", store.RepriceQuotesInput{Quotes: []store.RepriceQuote{{QuoteID: draft.ID, Lines: []store.RepriceLine{line}}}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/catalog/price-check/quotes", store.RepriceQuotesInput{}, http.StatusBadRequest, nil)
	tc.anonymous().do(http.MethodPost, "/api/catalog/price-check", store.PriceCheckInput{}, http.StatusUnauthorized, nil)
}

func TestSampleCaseStaysOutOfThePriceCheck(t *testing.T) {
	t.Parallel()
	env := newBackupTestEnv(t)
	env.login()
	sample := env.createSample()
	if _, err := env.db.Exec(`UPDATE cases SET is_sample = FALSE WHERE id = $1`, sample); err != nil {
		t.Fatal(err)
	}
	var quotes []store.Quote
	env.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quotes", sample), nil, http.StatusOK, &quotes)
	input := store.PriceCheckInput{}
	seen := map[string]bool{}
	for _, item := range quotes[0].Items {
		if seen[item.Trade+item.Name+item.BrandModel] {
			continue
		}
		seen[item.Trade+item.Name+item.BrandModel] = true
		var saved store.CatalogItem
		env.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: item.Trade, Name: item.Name, Unit: item.Unit, BrandModel: item.BrandModel, UnitPrice: item.UnitPrice, UnitCost: item.UnitCost + 5000}, http.StatusCreated, &saved)
		input.Items = append(input.Items, store.PriceCheckItem{ID: saved.ID, Price: item.UnitPrice, Cost: item.UnitCost})
	}
	if check := env.checkPrices(input); len(check.Open)+len(check.Signed) == 0 {
		t.Fatalf("a real case like the sample is not found: %+v", check)
	}
	if _, err := env.db.Exec(`UPDATE cases SET is_sample = TRUE WHERE id = $1`, sample); err != nil {
		t.Fatal(err)
	}
	if check := env.checkPrices(input); len(check.Open)+len(check.Signed) != 0 {
		t.Errorf("the sample case is in the price check: %+v", check)
	}
}

func TestCatalogPriceAdjustCanRaiseOnlyTheCost(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "木作", Name: "平釘天花板", Unit: "坪", UnitPrice: 3800, UnitCost: 2500}, http.StatusCreated, nil)
	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "木作", Name: "木作門片", Unit: "片", UnitPrice: 333}, http.StatusCreated, nil)
	var applied store.CatalogPriceAdjustResult
	tc.do(http.MethodPost, "/api/catalog/price-adjust", store.CatalogPriceAdjustInput{Mode: "percent", Value: 8, IncludeCost: true, KeepPrice: true}, http.StatusOK, &applied)
	if got := tc.catalogPrices()["平釘天花板"]; len(applied.Changes) != 1 || got.UnitPrice != 3800 || got.UnitCost != 2700 {
		t.Fatalf("applied = %+v, ceiling = %+v", applied, got)
	}
}
