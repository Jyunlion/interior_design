package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestQuoteDiscountReducesContractTotal(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "折讓測試"}, http.StatusCreated, &c)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	items := []map[string]any{item("木作", "系統櫃", "式", 1000, 123456)}
	path := fmt.Sprintf("/api/quotes/%d", quote.ID)

	tc.do(http.MethodPut, path, map[string]any{"items": items, "discount": 3456}, http.StatusOK, &quote)
	if quote.Subtotal != 123456 || quote.Discount != 3456 || quote.Total != 120000 {
		t.Fatalf("subtotal/discount/total = %d/%d/%d", quote.Subtotal, quote.Discount, quote.Total)
	}
	tc.do(http.MethodPut, path, map[string]any{"items": items}, http.StatusOK, &quote)
	if quote.Discount != 3456 || quote.Total != 120000 {
		t.Fatalf("omitting discount should keep it: %d/%d", quote.Discount, quote.Total)
	}
	tc.do(http.MethodPut, path, map[string]any{"items": items, "discount": -1}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path, map[string]any{"items": items, "discount": 123457}, http.StatusBadRequest, nil)
	small := []map[string]any{item("木作", "層板", "式", 1000, 1000)}
	tc.do(http.MethodPut, path, map[string]any{"items": small}, http.StatusBadRequest, nil)

	tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, &quote)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &c)
	if c.Summary.ContractTotal != 120000 {
		t.Errorf("contract total = %d, want discounted 120000", c.Summary.ContractTotal)
	}

	var next store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &next)
	if next.Discount != 3456 || next.Total != 120000 {
		t.Errorf("new version discount/total = %d/%d, want carried over", next.Discount, next.Total)
	}

	var other store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "複製測試"}, http.StatusCreated, &other)
	var copied store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", other.ID), map[string]any{"copyFromQuoteId": quote.ID}, http.StatusCreated, &copied)
	if copied.Discount != 0 || copied.Total != 123456 {
		t.Errorf("copied quote discount/total = %d/%d, want no discount", copied.Discount, copied.Total)
	}
}
