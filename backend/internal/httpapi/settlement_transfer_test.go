package httpapi

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) confirmedSettlementWithRequests() (int64, []store.PaymentMilestone, string) {
	tc.t.Helper()
	caseID := tc.discountedCase()
	milestones := tc.setMilestones(caseID, 300000, 150000, 50000)
	tc.recordPayment(milestones[0].ID, 300000, "2026-12-01", "")
	milestones[1] = tc.requestPayment(milestones[1].ID)
	*tc.clock = tc.clock.Add(time.Hour)
	milestones[2] = tc.requestPayment(milestones[2].ID)
	var record store.SettlementRecord
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &record)
	return caseID, milestones, record.ShareToken
}

func TestSettlementTransferNeedsConfirmedLatestStatement(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	_, _, token := tc.confirmedSettlementWithRequests()
	client := tc.anonymous()
	if view := tc.settlementShare(token); view.Transfer != nil {
		t.Fatalf("unconfirmed settlement offers transfer: %+v", view.Transfer)
	}
	client.do(http.MethodPost, "/api/share/"+token+"/transfer", transferInput(1000, "2026-12-10", ""), http.StatusConflict, nil)
	client.uploadPhotoTo("/api/share/"+token+"/transfer-photos", http.StatusConflict, nil)
}

func TestSettlementTransferSpreadsOverRequestedPayments(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	caseID, milestones, token := tc.confirmedSettlementWithRequests()
	client := tc.anonymous()
	client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "王小明"}, http.StatusOK, nil)

	view := tc.settlementShare(token)
	transfer := view.Transfer
	if transfer == nil || transfer.Reportable != 200000 || transfer.Reported != 0 || len(transfer.Lines) != 2 ||
		transfer.Lines[0].Name != milestones[1].Label || transfer.Lines[0].Due != 150000 || transfer.Lines[1].Due != 50000 {
		t.Fatalf("settlement transfer = %+v", transfer)
	}
	if summary := tc.caseSummary(caseID); summary.PendingTransferReports != 0 {
		t.Fatalf("pending reports before report = %d", summary.PendingTransferReports)
	}

	transferPath := "/api/share/" + token + "/transfer"
	client.do(http.MethodPost, transferPath, transferInput(200001, "2026-12-10", ""), http.StatusBadRequest, nil)
	client.do(http.MethodPost, transferPath, map[string]any{"amount": 1000, "transferredOn": "2026-12-10", "extra": 1}, http.StatusBadRequest, nil)

	photoID := uploadedPhotoID(client, "/api/share/"+token+"/transfer-photos")
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", token, photoID), nil, http.StatusOK, nil)
	input := transferInput(180000, "2026-12-10", "54321")
	input.PhotoIDs = []int64{photoID}
	client.do(http.MethodPost, transferPath, input, http.StatusCreated, &view)
	if view.Transfer == nil || view.Transfer.Reported != 180000 || view.Transfer.Reportable != 20000 ||
		view.Transfer.Lines[0].Reported != 150000 || view.Transfer.Lines[1].Reported != 30000 {
		t.Fatalf("after report = %+v", view.Transfer)
	}

	listed := tc.milestones(caseID)
	first, second := listed[1].TransferReports, listed[2].TransferReports
	if len(first) != 1 || first[0].Amount != 150000 || first[0].AccountLast5 != "54321" || first[0].PhotoID == nil || *first[0].PhotoID != photoID {
		t.Fatalf("first milestone reports = %+v", first)
	}
	if len(second) != 1 || second[0].Amount != 30000 || second[0].PhotoID != nil || second[0].ReportedBy != "業主" {
		t.Fatalf("second milestone reports = %+v", second)
	}
	if summary := tc.caseSummary(caseID); summary.PendingTransferReports != 2 || summary.OverdueTransferReported != 0 {
		t.Fatalf("summary pending/overdue reported = %d/%d", summary.PendingTransferReports, summary.OverdueTransferReported)
	}
	var cases []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &cases)
	if len(cases) != 1 || cases[0].Summary.PendingTransferReports != 2 {
		t.Fatalf("case list summary = %+v", cases)
	}

	client.do(http.MethodPost, transferPath, transferInput(20001, "2026-12-10", ""), http.StatusBadRequest, nil)
	client.do(http.MethodPost, transferPath, transferInput(20000, "2026-12-10", ""), http.StatusCreated, nil)
	client.do(http.MethodPost, transferPath, transferInput(1, "2026-12-10", ""), http.StatusConflict, nil)

	var recorded store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/record", first[0].ID),
		store.PaymentInput{PaidAmount: 150000, PaidOn: "2026-12-10"}, http.StatusOK, &recorded)
	if recorded.Status != domain.PaymentPaid {
		t.Fatalf("recorded = %+v", recorded)
	}

	response, err := http.Get(tc.server.URL + "/api/share/" + token)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(response.Body)
	_ = response.Body.Close()
	for _, leak := range []string{"unitCost", "54321", "reportedBy", "photoId"} {
		if strings.Contains(string(raw), leak) {
			t.Fatalf("settlement share leaks %q: %s", leak, raw)
		}
	}
}

func TestSettlementTransferShowsDismissedReport(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	caseID, _, token := tc.confirmedSettlementWithRequests()
	client := tc.anonymous()
	client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "王小明"}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+token+"/transfer", transferInput(1000, "2026-12-10", ""), http.StatusCreated, nil)
	report := tc.milestones(caseID)[1].TransferReports[0]
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/dismiss", report.ID), map[string]string{"reason": "帳上沒看到"}, http.StatusOK, nil)
	view := tc.settlementShare(token)
	if view.Transfer == nil || view.Transfer.DismissedReport == nil || view.Transfer.DismissedReport.Reason != "帳上沒看到" || view.Transfer.Reported != 0 {
		t.Fatalf("dismissed transfer = %+v", view.Transfer)
	}
	if summary := tc.caseSummary(caseID); summary.PendingTransferReports != 0 {
		t.Fatalf("pending after dismiss = %d", summary.PendingTransferReports)
	}
}
