package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) signedAfterTrial(wardrobe map[string]any) (int64, store.Quote) {
	tc.t.Helper()
	floor := marginItem("木地板", "超耐磨地板", 1000, 60000, 40000)
	caseID := tc.newCase("試算後改便宜")
	first := tc.newQuote(caseID)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", first.ID), map[string]any{"items": []map[string]any{marginItem("木作", "衣櫃", 1000, 100000, 70000), floor}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", first.ID), nil, http.StatusOK, nil)
	var next, sent store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/next-version", first.ID), nil, http.StatusCreated, &next)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", next.ID), map[string]any{"items": []map[string]any{wardrobe, floor}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", next.ID), nil, http.StatusOK, &sent)
	tc.confirmQuoteLink(sent.ShareToken, http.StatusOK)
	return caseID, sent
}

func TestACheaperItemNeverBringsItsOldCostBack(t *testing.T) {
	t.Parallel()
	for _, trial := range []struct {
		name                       string
		wardrobe                   map[string]any
		cost, estimated, inLibrary int64
		missing                    int
	}{
		{"cost not known yet", item("木作", "衣櫃", "式", 1000, 80000), 0, 40000, 70000, 1},
		{"cost at the same rate", marginItem("木作", "衣櫃", 1000, 80000, 56000), 56000, 96000, 56000, 0},
	} {
		t.Run(trial.name, func(t *testing.T) {
			t.Parallel()
			tc := newTestClient(t)
			tc.login()
			caseID, quote := tc.signedAfterTrial(trial.wardrobe)
			if quote.Items[0].UnitCost != trial.cost {
				t.Errorf("quote cost = %d, want %d", quote.Items[0].UnitCost, trial.cost)
			}
			profit := tc.profitOf(caseID)
			if profit.Signing == nil || profit.Signing.Cost != trial.estimated || profit.Signing.MissingCost != trial.missing || profit.Cost != trial.estimated {
				t.Errorf("profit = %+v, signing = %+v, want cost %d with %d missing", profit, profit.Signing, trial.estimated, trial.missing)
			}
			if trade := tc.tradeProfit(caseID, "木作"); trade.EstimatedCost != trial.cost || trade.MissingCost != trial.missing || trade.Unknown != (trial.missing > 0) {
				t.Errorf("carpentry = %+v", trade)
			}
			tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿木", Trade: "木作", Amount: 50000})
			tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿地", Trade: "木地板", Amount: 40000})
			tc.acceptCase(caseID)
			if margin := tc.marginOf(caseID); margin.EstimatedCost != trial.estimated || margin.MissingCostItems != trial.missing {
				t.Errorf("margin = %+v", margin)
			}
			if lookback := tc.lookbackOf(caseID); lookback.QuotedCost != trial.estimated || lookback.MissingCost != trial.missing {
				t.Errorf("lookback = %+v", lookback)
			}
			if cost := tc.catalogCost("衣櫃"); cost != trial.inLibrary {
				t.Errorf("item library cost = %d, want %d", cost, trial.inLibrary)
			}
		})
	}
}
