package httpapi

import (
	"fmt"
	"net/http"
	"net/url"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestPendingDeductionShowsClientOverpaidAmount(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	milestone := tc.setMilestones(caseID, 100000)[0]
	tc.recordPayment(milestone.ID, 100000, "2026-12-01", "")

	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": "取消壁紙", "items": []map[string]any{item("木作", "取消壁紙", "式", -1000, 30000)},
	}, http.StatusCreated, &order)
	if order.Billing == nil || order.Billing.Overpaid != 30000 {
		t.Fatalf("draft billing = %+v", order.Billing)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	view := tc.settlementShare(order.ShareToken)
	if view.ChangeOrder == nil || view.ChangeOrder.Billing == nil || view.ChangeOrder.Billing.Overpaid != 30000 {
		t.Fatalf("share billing = %+v", view.ChangeOrder)
	}

	var preview store.ChangeOrderBillingPreview
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/change-order-billing-preview?%s", caseID, url.Values{"amount": {"-12000"}}.Encode()), nil, http.StatusOK, &preview)
	if preview.Billing == nil || preview.Billing.Overpaid != 12000 {
		t.Fatalf("preview billing = %+v", preview.Billing)
	}
	var addition store.ChangeOrderBillingPreview
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/change-order-billing-preview?%s", caseID, url.Values{"amount": {"12000"}}.Encode()), nil, http.StatusOK, &addition)
	if addition.Billing == nil || addition.Billing.Overpaid != 0 {
		t.Fatalf("addition preview billing = %+v", addition.Billing)
	}

	tc.approvedChangeOrder(caseID, "取消窗簾", -1000, 10000)
	tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 4000, Method: store.PaymentMethodCash}, http.StatusCreated)
	var reloaded store.ChangeOrder
	tc.do(http.MethodGet, fmt.Sprintf("/api/change-orders/%d", order.ID), nil, http.StatusOK, &reloaded)
	if reloaded.Billing == nil || reloaded.Billing.Overpaid != 36000 {
		t.Fatalf("after earlier deduction and refund billing = %+v", reloaded.Billing)
	}
}
