package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestSettlementTransferBatchConfirmsEveryPart(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	caseID, _, token := tc.confirmedSettlementWithRequests()
	client := tc.anonymous()
	client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "王小明"}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+token+"/transfer", transferInput(180000, "2026-12-09", "54321"), http.StatusCreated, nil)

	listed := tc.milestones(caseID)
	first, second := listed[1].TransferReports, listed[2].TransferReports
	if len(first) != 1 || len(second) != 1 || first[0].BatchID == nil || second[0].BatchID == nil || *first[0].BatchID != *second[0].BatchID {
		t.Fatalf("settlement reports should share a batch: %+v / %+v", first, second)
	}
	batchPath := fmt.Sprintf("/api/transfer-batches/%d/record", *first[0].BatchID)
	client.do(http.MethodPost, batchPath, nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodPost, "/api/transfer-batches/999999/record", nil, http.StatusNotFound, nil)

	var result store.TransferBatchResult
	tc.do(http.MethodPost, batchPath, nil, http.StatusOK, &result)
	if result.Recorded != 2 || len(result.Receipts) != 2 {
		t.Fatalf("recorded = %+v", result)
	}
	listed = tc.milestones(caseID)
	for i, receipt := range result.Receipts {
		milestone := listed[i+1]
		if receipt.MilestoneID != milestone.ID || receipt.MilestoneName != milestone.Label || receipt.PaidOn != "2026-12-09" || receipt.ShareToken == "" || receipt.ShareToken != milestone.ShareToken {
			t.Fatalf("receipt %d = %+v, milestone %+v", i, receipt, milestone)
		}
		client.do(http.MethodGet, "/api/share/"+receipt.ShareToken, nil, http.StatusOK, nil)
	}
	if result.Receipts[0].Amount != 150000 || result.Receipts[1].Amount != 30000 {
		t.Fatalf("receipt amounts = %+v", result.Receipts)
	}
	if listed[1].Status != domain.PaymentPaid || listed[1].PaidAmount != 150000 || len(listed[1].TransferReports) != 0 {
		t.Fatalf("first milestone = %+v", listed[1])
	}
	if listed[2].PaidAmount != 30000 || len(listed[2].TransferReports) != 0 || len(listed[2].Payments) != 1 {
		t.Fatalf("second milestone = %+v", listed[2])
	}
	payment := listed[2].Payments[0]
	if payment.PaidOn != "2026-12-09" || payment.Method != store.PaymentMethodTransfer || payment.AccountLast5 != "54321" {
		t.Fatalf("batch payment = %+v", payment)
	}
	if summary := tc.caseSummary(caseID); summary.PendingTransferReports != 0 {
		t.Fatalf("pending after batch = %d", summary.PendingTransferReports)
	}
	tc.do(http.MethodPost, batchPath, nil, http.StatusConflict, nil)
}

func TestSettlementTransferBatchSkipsPartsConfirmedOneByOne(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	caseID, _, token := tc.confirmedSettlementWithRequests()
	client := tc.anonymous()
	client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "王小明"}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+token+"/transfer", transferInput(200000, "2026-12-09", ""), http.StatusCreated, nil)

	listed := tc.milestones(caseID)
	first := listed[1].TransferReports[0]
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/record", first.ID),
		store.PaymentInput{PaidAmount: 150000, PaidOn: "2026-12-09"}, http.StatusOK, nil)

	var result store.TransferBatchResult
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-batches/%d/record", *first.BatchID), nil, http.StatusOK, &result)
	listed = tc.milestones(caseID)
	if result.Recorded != 1 || len(result.Receipts) != 1 || result.Receipts[0].MilestoneID != listed[2].ID || listed[1].PaidAmount != 150000 || listed[2].Status != domain.PaymentPaid || listed[2].PaidAmount != 50000 {
		t.Fatalf("result %+v, milestones %+v / %+v", result, listed[1], listed[2])
	}
}

func TestPaymentLinkTransferHasNoBatch(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	caseID, milestones, _ := tc.confirmedSettlementWithRequests()
	if milestones[1].ShareToken == "" {
		t.Fatal("requested payment should have a link")
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+milestones[1].ShareToken+"/transfer", transferInput(1000, "2026-12-09", ""), http.StatusCreated, nil)
	if reports := tc.milestones(caseID)[1].TransferReports; len(reports) != 1 || reports[0].BatchID != nil {
		t.Fatalf("payment link report = %+v", reports)
	}
}
