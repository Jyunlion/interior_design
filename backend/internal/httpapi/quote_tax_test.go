package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestBusinessTaxCountsInQuoteChangeOrdersAndContract(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.do(http.MethodPut, "/api/studio", map[string]any{"name": "工作室", "issuesInvoices": true}, http.StatusOK, nil)
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "營業稅測試"}, http.StatusCreated, &c)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	if quote.TaxRate != 5 {
		t.Fatalf("first quote tax rate = %d, want 5 when the studio issues invoices", quote.TaxRate)
	}
	items := []map[string]any{item("木作", "系統櫃", "式", 1000, 110000)}
	path := fmt.Sprintf("/api/quotes/%d", quote.ID)

	tc.do(http.MethodPut, path, map[string]any{"items": items, "discount": 10000}, http.StatusOK, &quote)
	if quote.Subtotal != 110000 || quote.Discount != 10000 || quote.Tax != 5000 || quote.Total != 105000 {
		t.Fatalf("subtotal/discount/tax/total = %d/%d/%d/%d", quote.Subtotal, quote.Discount, quote.Tax, quote.Total)
	}
	tc.do(http.MethodPut, path, map[string]any{"items": items, "taxRate": 3}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, map[string]any{"items": items, "taxRate": 0}, http.StatusOK, &quote)
	if quote.Tax != 0 || quote.Total != 100000 || quote.Subtotal != 110000 {
		t.Fatalf("untaxed tax/total/subtotal = %d/%d/%d", quote.Tax, quote.Total, quote.Subtotal)
	}
	tc.do(http.MethodPut, path, map[string]any{"items": items, "taxRate": 5}, http.StatusOK, &quote)
	tc.do(http.MethodPut, path, map[string]any{"items": items}, http.StatusOK, &quote)
	if quote.TaxRate != 5 || quote.Total != 105000 {
		t.Fatalf("omitting taxRate should keep it: %d/%d", quote.TaxRate, quote.Total)
	}

	tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, &quote)
	client := tc.anonymous()
	var shared struct {
		Quote store.Quote `json:"quote"`
	}
	client.do(http.MethodGet, "/api/share/"+quote.ShareToken, nil, http.StatusOK, &shared)
	if shared.Quote.Tax != 5000 || shared.Quote.Total != 105000 {
		t.Errorf("client sees tax/total = %d/%d", shared.Quote.Tax, shared.Quote.Total)
	}
	client.do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)

	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{
		"title": "追加壁磚", "items": []map[string]any{item("泥作", "追加壁磚", "坪", 2000, 4500)},
	}, http.StatusCreated, &order)
	if order.TaxRate != 5 || order.Subtotal != 9000 || order.Tax != 450 || order.Total != 9450 {
		t.Fatalf("change order rate/subtotal/tax/total = %d/%d/%d/%d", order.TaxRate, order.Subtotal, order.Tax, order.Total)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	client.do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)

	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &c)
	if c.Summary.ContractTotal != 114450 || c.Summary.ContractTax != 5450 || c.Summary.TaxRate != 5 {
		t.Errorf("contract total/tax/rate = %d/%d/%d", c.Summary.ContractTotal, c.Summary.ContractTax, c.Summary.TaxRate)
	}
	var overview store.SettlementOverview
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/settlement", c.ID), nil, http.StatusOK, &overview)
	if q := overview.Current.Quote; q.Subtotal != 110000 || q.Tax != 5000 || q.Total != 105000 || overview.Current.ContractTotal != 114450 {
		t.Errorf("settlement quote = %+v, contract = %d", q, overview.Current.ContractTotal)
	}

	var next store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &next)
	if next.TaxRate != 5 || next.Tax != 5000 || next.Total != 105000 {
		t.Errorf("new version rate/tax/total = %d/%d/%d, want carried over", next.TaxRate, next.Tax, next.Total)
	}
}

func TestQuotesStayUntaxedWithoutInvoices(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "不開發票"}, http.StatusCreated, &c)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("木作", "層板", "式", 1000, 1000)}}, http.StatusOK, &quote)
	if quote.TaxRate != 0 || quote.Tax != 0 || quote.Total != 1000 {
		t.Fatalf("rate/tax/total = %d/%d/%d", quote.TaxRate, quote.Tax, quote.Total)
	}
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{
		"title": "追加", "items": []map[string]any{item("木作", "層板", "片", 1000, 800)},
	}, http.StatusCreated, &order)
	if order.Tax != 0 || order.Total != 800 {
		t.Fatalf("change order tax/total = %d/%d", order.Tax, order.Total)
	}
}
