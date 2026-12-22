package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) caseWithConfirmedQuote(total int64) int64 {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "追加減測試"}, http.StatusCreated, &c)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("水電", "全室配線", "式", 1000, total)}}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	return c.ID
}

func (tc *testClient) approvedChangeOrder(caseID int64, title string, quantityMilli, unitPrice int64) store.ChangeOrder {
	tc.t.Helper()
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": title, "items": []map[string]any{item("木作", title, "式", quantityMilli, unitPrice)},
	}, http.StatusCreated, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	tc.anonymous().do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	return order
}

func (tc *testClient) setMilestones(caseID int64, amounts ...int64) []store.PaymentMilestone {
	tc.t.Helper()
	inputs := make([]store.MilestoneInput, len(amounts))
	for i, amount := range amounts {
		inputs[i] = store.MilestoneInput{Name: fmt.Sprintf("第 %d 期", i+1), Amount: amount}
	}
	var payments paymentsResponse
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payments", caseID), paymentsRequest{Milestones: inputs}, http.StatusOK, &payments)
	return payments.Milestones
}

func (tc *testClient) milestones(caseID int64) []store.PaymentMilestone {
	tc.t.Helper()
	var payments paymentsResponse
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", caseID), nil, http.StatusOK, &payments)
	return payments.Milestones
}

func amountsOf(milestones []store.PaymentMilestone) []int64 {
	amounts := make([]int64, len(milestones))
	for i, milestone := range milestones {
		amounts[i] = milestone.Amount
	}
	return amounts
}

func TestApprovedAdditionGoesToNextUnrequestedMilestone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	milestones := tc.setMilestones(caseID, 50000, 30000, 20000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestones[0].ID), nil, http.StatusOK, nil)

	order := tc.approvedChangeOrder(caseID, "加做書櫃", 1000, 12000)

	got := tc.milestones(caseID)
	if fmt.Sprint(amountsOf(got)) != "[50000 42000 20000]" {
		t.Fatalf("amounts = %v", amountsOf(got))
	}
	if len(got[1].Adjustments) != 1 || got[1].Adjustments[0].ChangeOrderID != order.ID || got[1].Adjustments[0].Amount != 12000 {
		t.Fatalf("adjustments = %+v", got[1].Adjustments)
	}
}

func TestApprovedDeductionComesOffLastMilestones(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.setMilestones(caseID, 50000, 40000, 10000)

	tc.approvedChangeOrder(caseID, "取消天花板", -1000, 15000)

	got := tc.milestones(caseID)
	if fmt.Sprint(amountsOf(got)) != "[50000 35000 0]" {
		t.Fatalf("amounts = %v", amountsOf(got))
	}
	if len(got[1].Adjustments) != 1 || got[1].Adjustments[0].Amount != -5000 || got[2].Adjustments[0].Amount != -10000 {
		t.Fatalf("adjustments = %+v / %+v", got[1].Adjustments, got[2].Adjustments)
	}
}

func TestAdditionAfterAllMilestonesRequestedAddsNewMilestone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	milestones := tc.setMilestones(caseID, 100000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestones[0].ID), nil, http.StatusOK, nil)

	tc.approvedChangeOrder(caseID, "加裝插座", 1000, 3000)

	got := tc.milestones(caseID)
	if len(got) != 2 || got[1].Amount != 3000 || got[1].Name != "追加 #1 加裝插座" || got[1].Status != "pending" {
		t.Fatalf("milestones = %+v", got)
	}
}

func TestApprovalWithoutMilestonesLeavesBillingAlone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)

	tc.approvedChangeOrder(caseID, "加裝插座", 1000, 3000)

	var payments paymentsResponse
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", caseID), nil, http.StatusOK, &payments)
	if len(payments.Milestones) != 0 || payments.Suggested[0].Amount != 20600 {
		t.Fatalf("payments = %+v", payments)
	}
}
