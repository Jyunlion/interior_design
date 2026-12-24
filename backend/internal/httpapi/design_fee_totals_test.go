package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type designLedger struct {
	*testClient
	caseID   int64
	progress string
	signed   int64
	paid     int64
	steps    []string
}

func (tc *testClient) newDesignLedger(name string) *designLedger {
	tc.t.Helper()
	caseID := tc.newCase(name)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	return &designLedger{testClient: tc, caseID: caseID, progress: link.Token}
}

func (ledger *designLedger) sign(total int64) {
	ledger.signedAgreement(ledger.caseID, lumpSum(total))
	ledger.signed = total
	ledger.check(fmt.Sprintf("sign %d", total))
}

func (ledger *designLedger) find(matches func(store.PaymentMilestone) bool) *store.PaymentMilestone {
	fees := ledger.designFees(ledger.caseID)
	index := slices.IndexFunc(fees, matches)
	if index < 0 {
		return nil
	}
	return &fees[index]
}

func (ledger *designLedger) act(fee *store.PaymentMilestone, action string, body any) {
	if fee != nil {
		ledger.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/%s", fee.ID, action), body, http.StatusOK, nil)
	}
}

func (ledger *designLedger) bill() {
	ledger.act(ledger.find(func(fee store.PaymentMilestone) bool { return fee.Status == domain.PaymentPending }), "request", nil)
	ledger.check("bill")
}

func (ledger *designLedger) pay(amount int64) {
	fee := ledger.find(func(fee store.PaymentMilestone) bool { return fee.RequestedAt != nil && fee.PaidAt == nil })
	if fee == nil {
		fee = ledger.find(func(fee store.PaymentMilestone) bool { return fee.PaidAt == nil })
	}
	if fee != nil {
		amount = min(amount, fee.Amount-fee.PaidAmount)
		ledger.act(fee, "paid", store.PaymentInput{PaidAmount: amount, PaidOn: "2026-12-01"})
		ledger.paid += amount
	}
	ledger.check(fmt.Sprintf("pay %d", amount))
}

func (ledger *designLedger) withdraw() {
	ledger.act(ledger.find(func(fee store.PaymentMilestone) bool { return fee.RequestedAt != nil && fee.PaidAmount == 0 }), "withdraw", nil)
	ledger.check("withdraw")
}

func (ledger *designLedger) check(step string) {
	ledger.t.Helper()
	ledger.steps = append(ledger.steps, step)
	contract := max(ledger.signed, ledger.paid)
	remaining := contract - ledger.paid
	money := ledger.anonymous().shareView(ledger.progress).Progress.Money.DesignFees
	var outstanding int64
	for _, line := range money.Lines {
		if line.Amount <= 0 {
			ledger.t.Fatalf("%s: empty line %+v", strings.Join(ledger.steps, " → "), line)
		}
		outstanding += lineOutstanding(line)
	}
	summary := ledger.caseDetailSummary(ledger.caseID)
	got := [...]int64{money.Total, money.Paid, money.Remaining, outstanding, summary.DesignFeeTotal, summary.DesignPaidTotal}
	want := [...]int64{contract, ledger.paid, remaining, remaining, contract, ledger.paid}
	if got != want {
		ledger.t.Fatalf("%s: client total/paid/remaining, open lines, designer total/paid = %v, want %v", strings.Join(ledger.steps, " → "), got, want)
	}
}

func permutations(items []string) [][]string {
	if len(items) <= 1 {
		return [][]string{slices.Clone(items)}
	}
	var all [][]string
	for i := range items {
		rest := slices.Delete(slices.Clone(items), i, i+1)
		for _, tail := range permutations(rest) {
			all = append(all, append([]string{items[i]}, tail...))
		}
	}
	return all
}

func TestDesignFeeTotalsStayExactInEveryOrder(t *testing.T) {
	t.Parallel()
	for _, total := range []int64{123457, 50001, 20000} {
		t.Run(fmt.Sprint(total), func(t *testing.T) {
			t.Parallel()
			tc := newTestClient(t)
			tc.login()
			for _, order := range permutations([]string{"bill", "partial", "withdraw", "resign"}) {
				*tc.clock = tc.clock.Add(time.Hour)
				ledger := tc.newDesignLedger(strings.Join(order, "-"))
				ledger.sign(100000)
				ledger.bill()
				for _, step := range order {
					switch step {
					case "bill":
						ledger.bill()
					case "partial":
						ledger.pay(12000)
					case "withdraw":
						ledger.withdraw()
					case "resign":
						ledger.sign(total)
					}
				}
				ledger.withdraw()
				ledger.sign(90000)
				ledger.bill()
				ledger.pay(12000)
			}
		})
	}
}

func TestOverpaidDesignFeeIsCreditedToTheNextVersion(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	ledger := tc.newDesignLedger("周宅")
	ledger.sign(100000)
	ledger.act(ledger.find(func(store.PaymentMilestone) bool { return true }), "paid", store.PaymentInput{PaidAmount: 35000, PaidOn: "2026-12-01"})
	ledger.paid = 35000
	if draft := tc.startAgreement(ledger.caseID); draft.BilledBefore != 35000 {
		t.Fatalf("billed before = %d", draft.BilledBefore)
	}
	ledger.sign(120000)
	tc.wantDesignFees(ledger.caseID, "簽約 35000", "簽約（差額） 1000", "平面圖定案 48000", "施工圖交付 36000")
}

func TestLowerAgreementShrinksOnlyWhatIsStillUnpaid(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	ledger := tc.newDesignLedger("周宅")
	ledger.sign(100000)
	ledger.bill()
	ledger.pay(12000)
	fees := tc.designFees(ledger.caseID)
	var second store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", fees[1].ID), nil, http.StatusOK, &second)

	ledger.sign(20000)
	left := tc.wantDesignFees(ledger.caseID, "簽約 20000")
	if left[0].ShareToken != fees[0].ShareToken || left[0].Status != domain.PaymentPartial {
		t.Fatalf("partly paid installment = %+v", left[0])
	}
	if status, closed, _ := tc.closedLink(second.ShareToken); status != http.StatusGone || closed.Error != "payment_withdrawn" {
		t.Fatalf("dropped request = %d %+v", status, closed)
	}
	ledger.sign(12000)
	if closed := tc.wantDesignFees(ledger.caseID, "簽約 12000")[0]; closed.Status != domain.PaymentPaid || closed.PaidAt == nil {
		t.Fatalf("fully covered installment = %+v", closed)
	}
	var kept store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payment-records/%d/delete", left[0].Payments[0].ID), store.PaymentRecordDeleteInput{Reason: "記錯案件"}, http.StatusOK, &kept)
	ledger.paid = 0
	ledger.check("delete payment")
	ledger.withdraw()
	ledger.sign(80000)
	ledger.bill()
}

func TestReportedTransferIsNotTrimmedUntilItIsDismissed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	ledger := tc.newDesignLedger("周宅")
	ledger.sign(100000)
	ledger.bill()
	fee := tc.designFees(ledger.caseID)[0]
	tc.anonymous().do(http.MethodPost, "/api/share/"+fee.ShareToken+"/transfer", store.TransferReportInput{Amount: 30000, TransferredOn: "2026-12-01"}, http.StatusCreated, nil)
	tc.signedAgreement(ledger.caseID, lumpSum(20000))
	ledger.signed = 20000
	reported := tc.wantDesignFees(ledger.caseID, "簽約 30000")[0]
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/dismiss", reported.TransferReports[0].ID), store.TransferReportDismissInput{Reason: "沒有入帳"}, http.StatusOK, nil)
	ledger.check("dismiss report")
	tc.wantDesignFees(ledger.caseID, "簽約 20000")
}

func TestRejectingOneTransferForTwoDesignFeesTrimsThemOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	ledger := tc.newDesignLedger("周宅")
	ledger.sign(100000)
	planned := tc.designFees(ledger.caseID)
	first, second := tc.requestPayment(planned[0].ID), tc.requestPayment(planned[1].ID)
	tc.anonymous().do(http.MethodPost, "/api/share/"+first.ShareToken+"/transfer", store.TransferReportInput{Amount: first.Amount + second.Amount, TransferredOn: "2026-12-01",
		Bills: []store.TransferBillInput{{MilestoneID: first.ID, Amount: first.Amount}, {MilestoneID: second.ID, Amount: second.Amount}}}, http.StatusCreated, nil)
	tc.signedAgreement(ledger.caseID, lumpSum(20000))
	ledger.signed = 20000
	reported := tc.designFees(ledger.caseID)[0]
	var dismissal store.TransferBatchDismissal
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-batches/%d/dismiss", *reported.TransferReports[0].BatchID), nil, http.StatusOK, &dismissal)
	ledger.check("dismiss batch")
	if left := tc.wantDesignFees(ledger.caseID, "簽約 20000"); dismissal.ShareToken != left[0].ShareToken {
		t.Fatalf("dismissal = %+v, left %+v", dismissal, left)
	}
}
