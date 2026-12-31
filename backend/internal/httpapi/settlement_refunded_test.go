package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) refundedThenAddedCase() int64 {
	tc.t.Helper()
	caseID := tc.overpaidCase()
	tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 10000, Method: store.PaymentMethodTransfer}, http.StatusCreated)
	tc.approvedChangeOrder(caseID, "加回壁紙", 1000, 10000)
	return caseID
}

func TestSettlementStillAsksForMoneyOwedAfterARefund(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.refundedThenAddedCase()

	receivables := tc.receivables()
	if len(receivables.UnbilledCases) != 1 || receivables.UnbilledCases[0].Amount != 10000 {
		t.Fatalf("unbilled = %+v", receivables.UnbilledCases)
	}

	var record store.SettlementRecord
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &record)
	if record.Settlement.Balance != 0 || record.RefundedTotal != 10000 {
		t.Fatalf("the snapshot must leave refunds out: %+v refunded %d", record.Settlement, record.RefundedTotal)
	}
	pending, err := tc.store.PendingSettlements(t.Context(), []int64{caseID})
	if err != nil || pending[caseID].DueNow != 10000 {
		t.Fatalf("waiting for signature: due %d, %v", pending[caseID].DueNow, err)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+record.ShareToken+"/confirm", map[string]string{"name": "王小明"}, http.StatusOK, nil)
	overview := tc.settlementOverview(caseID)
	if overview.Uncovered != 0 || overview.Latest.Changed {
		t.Fatalf("the added installment covers it: uncovered %d changed %v", overview.Uncovered, overview.Latest.Changed)
	}
	if due, err := tc.store.SignedSettlementDue(t.Context(), caseID); err != nil || due != 10000 {
		t.Fatalf("signed due %d, %v", due, err)
	}

	added := tc.milestones(caseID)[1]
	if added.Amount != 10000 {
		t.Fatalf("added installment = %+v", added)
	}
	tc.recordPayment(added.ID, 4000, "2026-12-01", "")
	latest := tc.settlementOverview(caseID).Latest
	if latest.Changed || latest.Paid == nil || latest.Paid.Total != 4000 || latest.Paid.Due != 6000 {
		t.Fatalf("after a partial payment: changed %v paid %+v", latest.Changed, latest.Paid)
	}
	tc.recordPayment(added.ID, 6000, "2026-12-01", "")
	overview = tc.settlementOverview(caseID)
	if overview.Latest.Changed || overview.Latest.Paid.Due != 0 || overview.Uncovered != 0 {
		t.Fatalf("paid in full: changed %v paid %+v uncovered %d", overview.Latest.Changed, overview.Latest.Paid, overview.Uncovered)
	}
}

func TestRefundingAnOverpaidSignedSettlementKeepsItSigned(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.overpaidCase()
	tc.signedSettlementOf(caseID)
	refund := tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 10000, Method: store.PaymentMethodCash}, http.StatusCreated)
	if latest := tc.settlementOverview(caseID).Latest; latest.Changed || latest.Paid != nil {
		t.Fatalf("after the refund: %+v", latest)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/refunds/%d/delete", refund.ID), store.ClientRefundDeleteInput{}, http.StatusNoContent, nil)
	if overview := tc.settlementOverview(caseID); overview.Latest.Changed || overview.Uncovered != 0 || overview.Refundable != 10000 {
		t.Fatalf("after deleting the refund: %+v", overview)
	}
}
