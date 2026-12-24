package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func marginItem(trade, name string, quantityMilli, unitPrice, unitCost int64) map[string]any {
	line := item(trade, name, "式", quantityMilli, unitPrice)
	line["unitCost"] = unitCost
	return line
}

func (tc *testClient) caseWithCostedQuote(items ...map[string]any) int64 {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "毛利測試"}, http.StatusCreated, &c)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": items}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	return c.ID
}

func (tc *testClient) marginOf(caseID int64) store.CaseMargin {
	tc.t.Helper()
	var overview store.ReceivablesOverview
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
	for _, margin := range overview.Margins {
		if margin.CaseID == caseID {
			return margin
		}
	}
	tc.t.Fatalf("case %d missing from margins %+v", caseID, overview.Margins)
	return store.CaseMargin{}
}

func TestCaseMarginsIncludeEstimatedCostAndCompletion(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithCostedQuote(
		marginItem("水電", "全室配線", 1000, 300000, 200000),
		marginItem("木作", "系統櫃", 2000, 100000, 60000),
		item("油漆", "全室油漆", "式", 1000, 100000),
	)
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": "加做書櫃", "items": []map[string]any{marginItem("木作", "書櫃", 1000, 50000, 30000)},
	}, http.StatusCreated, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	tc.anonymous().do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": "未簽", "items": []map[string]any{marginItem("木作", "鞋櫃", 1000, 40000, 25000)},
	}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", caseID), store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 60000}, http.StatusCreated, nil)

	uncosted := tc.caseWithConfirmedQuote(200000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", uncosted), store.ExpenseInput{SpentOn: "2026-12-01", Payee: "老王", Amount: 5000}, http.StatusCreated, nil)

	margin := tc.marginOf(caseID)
	if margin.ContractTotal != 650000 || margin.EstimatedCost != 350000 || margin.MissingCostItems != 1 || margin.ExpenseTotal != 60000 || margin.Completed {
		t.Errorf("margin = %+v, want contract 650000, estimated cost 350000 from quote and signed change order, 1 item without cost, expenses 60000, not completed", margin)
	}
	if other := tc.marginOf(uncosted); other.EstimatedCost != 0 {
		t.Errorf("uncosted margin = %+v, want no estimated cost", other)
	}

	tc.acceptCase(caseID)
	if margin := tc.marginOf(caseID); !margin.Completed {
		t.Errorf("margin = %+v, want completed after client acceptance", margin)
	}
}
