package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestClientLimitIsKeptApartFromTheBudget(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var created store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "陳宅", "budget": 1200000}, http.StatusCreated, &created)
	path := fmt.Sprintf("/api/cases/%d", created.ID)
	read := func() caseDetail {
		t.Helper()
		var detail caseDetail
		tc.do(http.MethodGet, path, nil, http.StatusOK, &detail)
		return detail
	}
	if before := read(); before.ClientLimit != 0 || before.UnsignedQuote != nil {
		t.Fatalf("a new case has no limit and no quote: %d %+v", before.ClientLimit, before.UnsignedQuote)
	}

	tc.do(http.MethodPut, path+"/client-limit", store.ClientLimitInput{Limit: 950000}, http.StatusOK, nil)
	if kept := read(); kept.ClientLimit != 950000 || kept.Budget != 1200000 {
		t.Fatalf("limit %d, budget %d", kept.ClientLimit, kept.Budget)
	}
	tc.do(http.MethodPut, path+"/client-limit", store.ClientLimitInput{Limit: 900000, AsBudget: true}, http.StatusOK, nil)
	if kept := read(); kept.ClientLimit != 900000 || kept.Budget != 900000 {
		t.Fatalf("limit %d, budget %d", kept.ClientLimit, kept.Budget)
	}

	for _, limit := range []int64{0, -1, 1_000_000_001} {
		tc.do(http.MethodPut, path+"/client-limit", store.ClientLimitInput{Limit: limit}, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodPut, "/api/cases/999999/client-limit", store.ClientLimitInput{Limit: 1}, http.StatusNotFound, nil)

	var quote store.Quote
	tc.do(http.MethodPost, path+"/quotes", nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("木作", "天花板", "式", 1000, 968900)}}, http.StatusOK, nil)
	if quoted := read().UnsignedQuote; quoted == nil || quoted.ID != quote.ID || quoted.Total != 968900 {
		t.Fatalf("unsigned quote = %+v", quoted)
	}
}

func TestPriceDifferencesSayWhetherTheQuoteIsSigned(t *testing.T) {
	t.Parallel()
	qc := newQuotedCase(t)
	qc.save(http.StatusOK, floorLine())
	if view := qc.anonymous().shareView(qc.link); view.QuoteSigned {
		t.Fatal("nothing is signed yet")
	}
	oak := qc.picked("海島型", 18000)
	if owed := qc.caseSummary().SelectionPrices; len(owed) != 1 || owed[0] != (store.SelectionToPrice{ID: oak.ID, Owed: 18000}) {
		t.Fatalf("owed = %+v", owed)
	}
	gapOf := func() store.ReadinessGap {
		t.Helper()
		for _, open := range qc.finalDesign(qc.caseID).Open {
			if open.Kind == store.GapSelectionPrice {
				return open.ReadinessGap
			}
		}
		t.Fatal("the price difference is not listed")
		return store.ReadinessGap{}
	}
	if gap := gapOf(); !gap.BeforeSigning || gap.ID != oak.ID {
		t.Fatalf("before signing: %+v", gap)
	}
	shelf := qc.addSelection(qc.caseID, store.SelectionInput{Location: "客廳", Item: "層板", Spec: "白橡", Trade: "木作", PriceDelta: delta(9000)})
	qc.answer(http.StatusOK, confirmRequest{Choices: []int64{shelf.ID}})
	if gap := gapOf(); gap.ID != 0 || len(gap.Names) != 2 {
		t.Fatalf("two price differences share one line: %+v", gap)
	}

	var sent store.Quote
	qc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", qc.quote.ID), nil, http.StatusOK, &sent)
	qc.anonymous().do(http.MethodPost, "/api/share/"+sent.ShareToken+"/confirm", confirmRequest{Name: "陳小姐"}, http.StatusOK, nil)
	if gap := gapOf(); gap.BeforeSigning {
		t.Fatalf("after signing: %+v", gap)
	}
	if view := qc.anonymous().shareView(qc.link); !view.QuoteSigned {
		t.Fatal("the client signed the quote")
	}
}

func TestPastQuoteMarksItemsAddedByChangeOrders(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	old := tc.caseWithConfirmedQuote(100000)
	tc.approvedChangeOrder(old, "追加玄關櫃", 1000, 30000)
	var quotes []store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quotes", old), nil, http.StatusOK, &quotes)
	fresh := tc.newCase("陳宅")
	bring := func(changes string) []store.PastQuoteItem {
		t.Helper()
		var past store.PastQuote
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quote-sources/%d?changes=%s", fresh, quotes[0].ID, changes), nil, http.StatusOK, &past)
		return past.Items
	}
	if items := bring("true"); len(items) != 2 || items[0].FromChange || !items[1].FromChange || items[1].Name != "追加玄關櫃" {
		t.Fatalf("with change orders = %+v", items)
	}
	if items := bring("false"); len(items) != 1 || items[0].FromChange {
		t.Fatalf("original quote = %+v", items)
	}
}
