package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestProgressMoneyPaidIsNetOfClientRefunds(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.overpaidCase()
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)

	before, _ := tc.progressMoney(progress.Token)
	if sectionTotals(before.Construction) != "90000/100000/0" || len(before.Refunds) != 0 || before.Refunds == nil || before.RefundedTotal != 0 {
		t.Fatalf("before refunds: %s refunds %+v", sectionTotals(before.Construction), before.Refunds)
	}

	const note = "REFUNDNOTECANARY"
	tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-11-30", Amount: 6000, Method: store.PaymentMethodTransfer, Note: note, AccountLast5: "12345"}, http.StatusCreated)
	tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 1000, Method: store.PaymentMethodCash, Note: note}, http.StatusCreated)

	money, body := tc.progressMoney(progress.Token)
	if sectionTotals(money.Construction) != "90000/93000/0" || money.PaidTotal != 93000 || money.RefundedTotal != 7000 {
		t.Fatalf("after refunds: %s paidTotal %d refunded %d", sectionTotals(money.Construction), money.PaidTotal, money.RefundedTotal)
	}
	want := []shareMoneyRefund{
		{RefundedOn: "2026-11-30", Amount: 6000, Method: store.PaymentMethodTransfer, AccountLast5: "12345"},
		{RefundedOn: "2026-12-01", Amount: 1000, Method: store.PaymentMethodCash},
	}
	if fmt.Sprint(money.Refunds) != fmt.Sprint(want) {
		t.Fatalf("refunds = %+v, want %+v", money.Refunds, want)
	}
	if strings.Contains(body, note) {
		t.Fatalf("progress share leaks the refund note: %s", body)
	}
}

func TestShareMoneyRemainingCountsRefundsBeyondTheOverpayment(t *testing.T) {
	t.Parallel()
	refunds := []store.ClientRefund{{RefundedOn: "2026-11-30", Amount: 15000, Method: store.PaymentMethodTransfer, Note: "內部備註"}}
	totals := domain.Settlement{ContractTotal: 90000, PaidTotal: 100000, Balance: -10000}
	money := buildShareMoney(shareMoneySources{Totals: totals, Ready: true, Refunds: refunds})
	if sectionTotals(money.Construction) != "90000/85000/5000" || money.RemainingTotal != 5000 || money.RefundedTotal != 15000 {
		t.Fatalf("refund beyond overpayment: %s remaining %d", sectionTotals(money.Construction), money.RemainingTotal)
	}
}
