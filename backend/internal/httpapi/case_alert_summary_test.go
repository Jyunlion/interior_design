package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestSigningTheAgreementMakesItsFirstInstallmentBillable(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(1000000)
	tc.setMilestones(caseID, 300000, 700000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "丈量費", "amount": 5000}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "平面圖定案", "amount": 40000}, http.StatusCreated, nil)
	agreement := tc.sentAgreement(caseID, agreementInput())
	if ready := tc.caseSummary(caseID).BillingReady; ready != 1 {
		t.Fatalf("ready before the agreement is signed = %d, want only the quote deposit", ready)
	}
	*tc.clock = time.Date(2026, 12, 3, 17, 0, 0, 0, time.UTC)
	tc.signAgreement(agreement.ShareToken, http.StatusOK)

	if ready := tc.caseSummary(caseID).BillingReady; ready != 2 {
		t.Fatalf("ready with both signed = %d, want 2", ready)
	}
	overview := tc.receivables().BillingReady
	if len(overview) != 2 || overview[1].Name != "設計費（簽約）" || overview[1].Amount != 30000 || overview[1].MetOn != "2026-12-04" || overview[1].TriggerKind != domain.BillingTriggerAgreementSigned {
		t.Fatalf("money page billing ready = %+v", overview)
	}
	var signed store.PaymentMilestone
	for _, fee := range tc.paymentsResponse(caseID).DesignFees {
		if fee.Name == "簽約" {
			signed = fee
		} else if fee.Trigger != nil {
			t.Fatalf("%s should have no billing trigger: %+v", fee.Name, fee.Trigger)
		}
	}
	if signed.Trigger == nil || !signed.Trigger.Ready || signed.Trigger.MetOn != "2026-12-04" {
		t.Fatalf("signed installment = %+v", signed)
	}
	if ready := cashFlowItemsOf(tc.cashFlow("", http.StatusOK), store.CashFlowReady); len(ready) != 2 {
		t.Fatalf("ready cash flow items = %+v", ready)
	}
	feed := calendarPath(tc.calendarFeedToken(http.MethodPost))
	if _, body := tc.anonymous().getCalendar(feed, "", http.StatusOK); !strings.Contains(body, "業主已簽設計委託單") {
		t.Fatalf("calendar misses the signed design fee:\n%s", body)
	}

	tc.requestPayment(signed.ID)
	if ready := tc.caseSummary(caseID).BillingReady; ready != 1 {
		t.Fatalf("ready after billing the design fee = %d, want 1", ready)
	}
}

func TestANewAgreementVersionOnlyMakesTheRestOfItsFirstInstallmentBillable(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	first := tc.sentAgreement(caseID, agreementInput())
	tc.signAgreement(first.ShareToken, http.StatusOK)
	tc.requestPayment(tc.designFees(caseID)[0].ID)

	same := tc.sentAgreement(caseID, agreementInput())
	tc.signAgreement(same.ShareToken, http.StatusOK)
	tc.wantDesignFees(caseID, "簽約 30000", "平面圖定案 40000", "施工圖交付 30000")
	if ready := tc.receivables().BillingReady; len(ready) != 0 {
		t.Fatalf("the first installment was already billed: %+v", ready)
	}

	dearer := tc.sentAgreement(caseID, agreementInput(lumpSum(120000)))
	tc.signAgreement(dearer.ShareToken, http.StatusOK)
	if ready := tc.receivables().BillingReady; len(ready) != 1 || ready[0].Name != "設計費（簽約・差額）" || ready[0].Amount != 6000 {
		t.Fatalf("billable after the dearer version = %+v", ready)
	}
}

func TestCaseSummaryCountsTheSamePayablesAsHome(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 17, 0, 0, 0, time.UTC)
	lin, wang := tc.newCase("林宅"), tc.newCase("王宅")
	claim := tc.claimOnNewLink(lin, "木作", "老李", "老李", 60000, "天花板")
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", claim.ID), map[string]any{"amount": 60000, "spentOn": "2026-11-20"}, http.StatusOK, nil)
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Amount: 20000, Note: "今天", ExpectedPayOn: "2026-12-10"})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Amount: 3000, Note: "明天", ExpectedPayOn: "2026-12-11"})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Amount: 3000, Note: "沒填"})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Amount: 3000, Note: "已付", Paid: true, PaidOn: "2026-12-02", ExpectedPayOn: "2026-12-05"})
	*tc.clock = time.Date(2026, 12, 9, 16, 30, 0, 0, time.UTC)
	tc.login()

	if due := tc.duePayableNotes(); len(due) != 2 {
		t.Fatalf("home payables = %v", due)
	}
	if summary := tc.caseSummary(lin); summary.PayablesDue != 2 || summary.PayablesDueAmount != 80000 || summary.PayablesDueOn != "2026-12-09" {
		t.Fatalf("payables due = %d, %d, %s", summary.PayablesDue, summary.PayablesDueAmount, summary.PayablesDueOn)
	}
	if summary := tc.caseSummary(wang); summary.PayablesDue != 0 {
		t.Fatalf("another case's payables leaked in: %+v", summary)
	}
	if _, body := tc.anonymous().fetch("/api/share/" + tc.progressToken(lin)); strings.Contains(string(body), "payablesDue") {
		t.Fatal("the client link shows what the designer owes")
	}
}

func TestPaymentsOfACaseWithoutInstallmentsAreEmptyLists(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(80000)
	var lists map[string]json.RawMessage
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", caseID), nil, http.StatusOK, &lists)
	for _, name := range []string{"milestones", "designFees"} {
		if got := string(lists[name]); got != "[]" {
			t.Errorf("%s = %s, want an empty list", name, got)
		}
	}
}
