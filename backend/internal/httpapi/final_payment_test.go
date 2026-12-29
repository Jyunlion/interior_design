package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) casePayments(caseID int64) paymentsResponse {
	tc.t.Helper()
	var payments paymentsResponse
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", caseID), nil, http.StatusOK, &payments)
	return payments
}

func (tc *testClient) signedSettlementOf(caseID int64) store.SettlementRecord {
	tc.t.Helper()
	var record store.SettlementRecord
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &record)
	tc.anonymous().do(http.MethodPost, "/api/share/"+record.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	return record
}

func TestASettlementSignedBeforeAnyInstallmentIsBilledAtOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	tc.signedAgreementFor(caseID, taxedFee, creditPercent(50))
	quote := tc.editQuote(tc.newQuote(caseID).ID, 1000000, map[string]any{"discount": 20000, "taxRate": 5, "applyDesignCredit": true})
	tc.confirmQuoteLink(tc.quoteAction(quote.ID, "send", http.StatusOK).ShareToken, http.StatusOK)
	tc.approvedChangeOrder(caseID, "追加層板", 1000, 30000)
	tc.approvedChangeOrder(caseID, "取消壁紙", -1000, 12000)
	usual := tc.casePayments(caseID)
	if usual.SplitBase.FinalPayment != 0 || len(usual.Suggested) < 2 {
		t.Fatalf("before the settlement: %+v, suggested %+v", usual.SplitBase, usual.Suggested)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, nil)
	if unsigned := tc.casePayments(caseID); unsigned.SplitBase.FinalPayment != 0 || len(unsigned.Suggested) != len(usual.Suggested) {
		t.Fatalf("a settlement nobody signed yet gives %+v", unsigned.SplitBase)
	}

	record := tc.signedSettlementOf(caseID)
	asked := record.Settlement.DueNow
	if asked != 976500+31500-12600 {
		t.Fatalf("the settlement asks for %d: %+v", asked, record.Settlement)
	}
	offered := tc.casePayments(caseID)
	if offered.SplitBase.FinalPayment != asked || len(offered.Suggested) != 1 || offered.Suggested[0] != (store.MilestoneInput{Name: "尾款", Amount: asked, PercentMilli: 100000}) {
		t.Fatalf("after signing: %+v, suggested %+v", offered.SplitBase, offered.Suggested)
	}

	var set paymentsResponse
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payments", caseID), map[string]any{"milestones": offered.Suggested}, http.StatusOK, &set)
	if len(set.Milestones) != 1 || set.Milestones[0].Trigger == nil || !set.Milestones[0].Trigger.Ready || set.SplitBase.FinalPayment != 0 {
		t.Fatalf("the final payment is not ready to bill: %+v", set.Milestones)
	}
	if settled := set.Milestones[0].Trigger; !settled.Settled || settled.MetOn == "" {
		t.Errorf("billed because of %+v, want the signed settlement", settled)
	}
	tc.requestPayment(set.Milestones[0].ID)
	if latest := tc.settlementOverview(caseID).Latest; latest.Changed || latest.Version != 1 {
		t.Fatalf("after billing it: %+v", latest)
	}
	tc.recordPayment(set.Milestones[0].ID, asked, "2026-12-09", "")
	latest := tc.settlementOverview(caseID).Latest
	if latest.Changed || latest.Version != 1 || latest.Paid == nil || latest.Paid.Due != 0 || latest.Paid.Total != asked {
		t.Fatalf("after it is paid: %+v, %+v", latest, latest.Paid)
	}
}

func TestAnOutdatedSettlementIsNotBilledAtOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.discountedCase()
	tc.signedSettlementOf(caseID)
	if offered := tc.casePayments(caseID).SplitBase.FinalPayment; offered != 500000 {
		t.Fatalf("offered %d", offered)
	}
	tc.approvedChangeOrder(caseID, "追加層板", 1000, 30000)
	if changed := tc.casePayments(caseID); changed.SplitBase.FinalPayment != 0 || len(changed.Suggested) < 2 {
		t.Fatalf("after another change order: %+v", changed.SplitBase)
	}
}
