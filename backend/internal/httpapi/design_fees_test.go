package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestDesignFeesBillSeparatelyFromConstruction(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "先收設計費"}, http.StatusCreated, &c)
	feesPath := fmt.Sprintf("/api/cases/%d/design-fees", c.ID)
	tc.do(http.MethodPost, feesPath, map[string]any{"name": "丈量費", "amount": 0}, http.StatusBadRequest, nil)
	tc.anonymous().do(http.MethodPost, feesPath, map[string]any{"name": "丈量費", "amount": 3000}, http.StatusUnauthorized, nil)

	var measuring, design store.PaymentMilestone
	tc.do(http.MethodPost, feesPath, map[string]any{"name": "丈量費", "amount": 3000}, http.StatusCreated, &measuring)
	tc.do(http.MethodPost, feesPath, map[string]any{"name": "設計費", "amount": 96000}, http.StatusCreated, &design)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", measuring.ID), nil, http.StatusOK, &measuring)
	if measuring.ShareToken == "" {
		t.Fatalf("design fee request has no link: %+v", measuring)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", measuring.ID), store.PaymentInput{PaidAmount: 3000, PaidOn: "2026-12-01"}, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/payments/%d", measuring.ID), nil, http.StatusConflict, nil)

	var payments paymentsResponse
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", c.ID), nil, http.StatusOK, &payments)
	if len(payments.DesignFees) != 2 || len(payments.Milestones) != 0 {
		t.Fatalf("payments: %+v", payments)
	}

	caseID := c.ID
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("木作", "櫃體", "式", 1000, 500000)}}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	milestones := tc.setMilestones(caseID, 300000, 200000)
	if len(milestones) != 2 {
		t.Fatalf("construction milestones blocked by design fee billing: %+v", milestones)
	}
	tc.approvedChangeOrder(caseID, "追加層板", 1000, 20000)
	if got := amountsOf(tc.milestones(caseID)); fmt.Sprint(got) != "[320000 200000]" {
		t.Fatalf("construction amounts = %v", got)
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", caseID), nil, http.StatusOK, &payments)
	if amountsOf(payments.DesignFees)[1] != 96000 {
		t.Fatalf("change order touched design fees: %+v", payments.DesignFees)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/payments/%d", milestones[0].ID), nil, http.StatusConflict, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/payments/%d", design.ID), nil, http.StatusNoContent, nil)

	var after store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &after)
	if after.Summary.PaidTotal != 0 || after.Summary.DesignPaidTotal != 3000 || after.Summary.DesignFeeTotal != 3000 || after.Summary.ContractTotal != 520000 {
		t.Fatalf("summary: %+v", after.Summary)
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if len(view.Progress.DesignFees) != 1 || len(view.Progress.Payments) != 2 || view.Progress.Summary.DesignPaidTotal != 0 {
		t.Fatalf("progress: fees=%+v payments=%d summary=%+v", view.Progress.DesignFees, len(view.Progress.Payments), view.Progress.Summary)
	}
}
