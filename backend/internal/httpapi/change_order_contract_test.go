package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestChangeOrderLinkShowsContractBeside(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(1000000)
	tc.approvedChangeOrder(caseID, "加做書櫃", 1000, 50000)

	var pending store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": "改用超耐磨地板", "items": []map[string]any{item("地板", "超耐磨", "坪", 10000, 3000)},
	}, http.StatusCreated, &pending)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", pending.ID), nil, http.StatusOK, &pending)

	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+pending.ShareToken, nil, http.StatusOK, &view)
	if view.Contract == nil || *view.Contract != (shareContract{QuoteTotal: 1000000, OtherApprovedChange: 50000}) {
		t.Fatalf("contract = %+v", view.Contract)
	}

	tc.anonymous().do(http.MethodPost, "/api/share/"+pending.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	tc.anonymous().do(http.MethodGet, "/api/share/"+pending.ShareToken, nil, http.StatusOK, &view)
	if view.Contract == nil || view.Contract.OtherApprovedChange != 50000 {
		t.Errorf("after approval contract = %+v, want this order excluded from the other changes", view.Contract)
	}
}

func TestChangeOrderLinkWithoutConfirmedQuoteHasNoContract(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "沒有報價"}, http.StatusCreated, &c)
	order := tc.approvedChangeOrder(c.ID, "加做書櫃", 1000, 50000)
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+order.ShareToken, nil, http.StatusOK, &view)
	if view.Contract != nil {
		t.Errorf("contract = %+v, want omitted", view.Contract)
	}
}
