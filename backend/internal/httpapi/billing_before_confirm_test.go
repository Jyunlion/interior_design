package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestConstructionBillingWaitsForConfirmedQuote(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("簽約前請款")
	quote := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 300000))
	first := tc.setMilestones(caseID, 90000, 210000)[0]
	requestPath := func(id int64) string { return fmt.Sprintf("/api/payments/%d/request", id) }

	var failure errorResponse
	tc.do(http.MethodPost, requestPath(first.ID), nil, http.StatusConflict, &failure)
	if failure.Message != "報價還沒確認，業主簽名後才能請款" {
		t.Fatalf("draft quote message: %+v", failure)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.do(http.MethodPost, requestPath(first.ID), nil, http.StatusConflict, nil)
	if got := tc.milestones(caseID)[0]; got.RequestedAt != nil {
		t.Fatalf("milestone requested before confirmation: %+v", got)
	}

	var fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), store.MilestoneInput{Name: "設計費", Amount: 30000}, http.StatusCreated, &fee)
	tc.do(http.MethodPost, requestPath(fee.ID), nil, http.StatusOK, &fee)
	if fee.RequestedAt == nil {
		t.Fatalf("design fee should be billable before confirmation: %+v", fee)
	}
	expense := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "全國電子", Amount: 5000, Paid: true, Reimbursable: true})
	var advance store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/advances", caseID), store.AdvanceBillInput{ExpenseIDs: []int64{expense.ID}}, http.StatusCreated, &advance)
	tc.do(http.MethodPost, requestPath(advance.ID), nil, http.StatusOK, &advance)
	if advance.RequestedAt == nil {
		t.Fatalf("advance should be billable before confirmation: %+v", advance)
	}

	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	var requested store.PaymentMilestone
	tc.do(http.MethodPost, requestPath(first.ID), nil, http.StatusOK, &requested)
	if requested.RequestedAt == nil {
		t.Fatalf("confirmed quote should allow billing: %+v", requested)
	}
}
