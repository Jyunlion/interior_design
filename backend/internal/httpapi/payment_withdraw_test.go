package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestRequestPaymentTwiceRequestsOnlyThatMilestone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var home store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅", "clientName": "王小姐"}, http.StatusCreated, &home)
	tc.confirmedQuoteVersion(home.ID, item("木作", "系統櫃", "式", 1000, 500000))
	milestones := tc.setMilestones(home.ID, 300000, 200000)
	first := milestones[0].ID

	var once, twice store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", first), nil, http.StatusOK, &once)
	*tc.clock = tc.clock.Add(time.Second)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", first), nil, http.StatusOK, &twice)
	if !twice.RequestedAt.Equal(*once.RequestedAt) || twice.ShareToken != once.ShareToken {
		t.Fatalf("second request changed the milestone: %+v vs %+v", twice, once)
	}
	if listed := tc.milestones(home.ID); listed[1].RequestedAt != nil {
		t.Fatalf("next milestone was requested: %+v", listed[1])
	}
}

func TestWithdrawPaymentRequest(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var home store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅", "clientName": "王小姐"}, http.StatusCreated, &home)
	tc.confirmedQuoteVersion(home.ID, item("木作", "系統櫃", "式", 1000, 500000))
	milestones := tc.setMilestones(home.ID, 300000, 200000)
	first, second := milestones[0].ID, milestones[1].ID
	withdraw := func(id int64) string { return fmt.Sprintf("/api/payments/%d/withdraw", id) }

	tc.do(http.MethodPost, withdraw(second), nil, http.StatusConflict, nil)
	tc.do(http.MethodPost, withdraw(999999), nil, http.StatusNotFound, nil)

	var requested store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", first), nil, http.StatusOK, &requested)
	tc.anonymous().do(http.MethodPost, withdraw(first), nil, http.StatusUnauthorized, nil)

	*tc.clock = tc.clock.Add(time.Hour)
	var withdrawn store.PaymentMilestone
	tc.do(http.MethodPost, withdraw(first), nil, http.StatusOK, &withdrawn)
	if withdrawn.RequestedAt != nil || withdrawn.Status != domain.PaymentPending || withdrawn.ShareToken != "" {
		t.Fatalf("withdrawn = %+v", withdrawn)
	}
	if withdrawn.WithdrawnAt == nil || !withdrawn.WithdrawnAt.Equal(*tc.clock) {
		t.Fatalf("withdrawnAt = %v, want %v", withdrawn.WithdrawnAt, *tc.clock)
	}

	var gone errorResponse
	tc.anonymous().do(http.MethodGet, "/api/share/"+requested.ShareToken, nil, http.StatusGone, &gone)
	if gone.Error != "payment_withdrawn" || gone.Message != "此請款已撤回，目前不需要付款。如有疑問請聯絡設計師。" {
		t.Fatalf("withdrawn link = %+v", gone)
	}
	tc.do(http.MethodPost, withdraw(first), nil, http.StatusConflict, nil)

	var again store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", first), nil, http.StatusOK, &again)
	if again.ShareToken == "" || again.ShareToken == requested.ShareToken || again.Status != domain.PaymentRequested {
		t.Fatalf("re-request = %+v", again)
	}
	status, reissued, body := tc.closedLink(requested.ShareToken)
	if status != http.StatusGone || reissued.Error != "payment_reissued" || !strings.Contains(reissued.Message, "最新的請款連結") || strings.Contains(reissued.Message, "不需要付款") || strings.Contains(body, again.ShareToken) {
		t.Fatalf("link of the withdrawn request after a new one = %d %s", status, body)
	}
	tc.anonymous().do(http.MethodGet, "/api/share/"+again.ShareToken, nil, http.StatusOK, nil)

	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", first), store.PaymentInput{PaidAmount: 300000, PaidOn: "2026-12-02"}, http.StatusOK, nil)
	if _, settled, _ := tc.closedLink(requested.ShareToken); settled.Error != "payment_withdrawn" {
		t.Fatalf("a paid request must not ask for money again: %+v", settled)
	}
	var refused errorResponse
	tc.do(http.MethodPost, withdraw(first), nil, http.StatusConflict, &refused)
	if refused.Message != "這個節點已收款" {
		t.Fatalf("withdraw after payment = %+v", refused)
	}
}

func TestRevokedLinkIsNotShownAsWithdrawn(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var home store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅", "clientName": "王小姐"}, http.StatusCreated, &home)
	tc.confirmedQuoteVersion(home.ID, item("木作", "系統櫃", "式", 1000, 500000))
	first := tc.setMilestones(home.ID, 300000)[0].ID
	var requested store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", first), nil, http.StatusOK, &requested)
	tc.do(http.MethodDelete, "/api/share-links/"+requested.ShareToken, nil, http.StatusNoContent, nil)
	var missing errorResponse
	tc.anonymous().do(http.MethodGet, "/api/share/"+requested.ShareToken, nil, http.StatusNotFound, &missing)
	if missing.Error != "link_not_found" {
		t.Fatalf("revoked link = %+v", missing)
	}
}

func TestWithdrawAdvanceRequestKeepsItemsBilled(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.discountedCase()
	fridge := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-20", Payee: "全國電子", Amount: 32000, Note: "冰箱", Paid: true, Reimbursable: true})
	var advance store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/advances", caseID), store.AdvanceBillInput{ExpenseIDs: []int64{fridge.ID}}, http.StatusCreated, &advance)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", advance.ID), nil, http.StatusOK, nil)

	var withdrawn store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/withdraw", advance.ID), nil, http.StatusOK, &withdrawn)
	if withdrawn.Status != domain.PaymentPending || len(withdrawn.AdvanceItems) != 1 {
		t.Fatalf("withdrawn advance = %+v", withdrawn)
	}
	payments := tc.payments(caseID)
	if len(payments.UnbilledAdvances) != 0 || len(payments.Advances) != 1 {
		t.Fatalf("withdrawing must keep the advance billed: %+v", payments)
	}
}
