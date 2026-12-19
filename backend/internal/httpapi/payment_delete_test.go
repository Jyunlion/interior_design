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

func (tc *testClient) deletePaymentRecord(id int64, reason string, status int) store.PaymentMilestone {
	tc.t.Helper()
	var milestone store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payment-records/%d/delete", id), store.PaymentRecordDeleteInput{Reason: reason}, status, &milestone)
	return milestone
}

func TestDeletingPaymentRecordReopensMilestoneAndKeepsAudit(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, milestones := tc.requestedMilestoneFor("陳先生", 100000)
	tc.recordPayment(milestones[0].ID, 40000, "2026-12-01", "AB-1")
	paid := tc.recordPayment(milestones[0].ID, 66000, "2026-12-01", "AB-2")
	if paid.Status != domain.PaymentPaid || paid.PaidAmount != 106000 {
		t.Fatalf("paid milestone = %+v", paid)
	}
	wrong := paid.Payments[1]

	tc.do(http.MethodPost, fmt.Sprintf("/api/payment-records/%d/delete", wrong.ID), map[string]any{"reason": "x", "amount": 1}, http.StatusBadRequest, nil)
	tc.deletePaymentRecord(wrong.ID, strings.Repeat("錯", 101), http.StatusBadRequest)
	tc.deletePaymentRecord(999999, "", http.StatusNotFound)
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/payment-records/%d/delete", wrong.ID), store.PaymentRecordDeleteInput{}, http.StatusUnauthorized, nil)

	reopened := tc.deletePaymentRecord(wrong.ID, " 金額打錯 ", http.StatusOK)
	if reopened.Status != domain.PaymentPartial || reopened.PaidAmount != 40000 || reopened.PaidAt != nil || reopened.ReceiptNo != "AB-1" || len(reopened.Payments) != 1 {
		t.Fatalf("milestone after delete = %+v", reopened)
	}
	tc.deletePaymentRecord(wrong.ID, "", http.StatusNotFound)

	if report := tc.monthlyReport("2026-12"); report.Received != 40000 {
		t.Fatalf("monthly report received = %d", report.Received)
	}
	if overview := tc.receivables(); overview.CollectedThisMonth != 40000 || overview.Outstanding != 60000 {
		t.Fatalf("receivables = %+v", overview)
	}

	var listed paymentsResponse
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", caseID), nil, http.StatusOK, &listed)
	deleted := listed.Milestones[0].DeletedPayments
	if len(deleted) != 1 || deleted[0].Amount != 66000 || deleted[0].PaidOn != "2026-12-01" || deleted[0].ReceiptNo != "AB-2" ||
		deleted[0].Reason != "金額打錯" || deleted[0].DeletedAt.IsZero() {
		t.Fatalf("deleted payments = %+v", deleted)
	}

	response, err := http.Get(tc.server.URL + "/api/share/" + paid.ShareToken)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(response.Body)
	_ = response.Body.Close()
	for _, leak := range []string{"deletedPayments", "金額打錯", "66000"} {
		if strings.Contains(string(raw), leak) {
			t.Fatalf("receipt link leaks %q: %s", leak, raw)
		}
	}

	fixed := tc.recordPayment(milestones[0].ID, 60000, "2026-12-01", "AB-2")
	if fixed.Status != domain.PaymentPaid || fixed.PaidAmount != 100000 {
		t.Fatalf("re-recorded milestone = %+v", fixed)
	}
}

func TestDeletingWaivedPaymentClearsWaiver(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	_, milestones := tc.requestedMilestoneFor("陳先生", 100000)
	partial := tc.recordPayment(milestones[0].ID, 99000, "2026-12-01", "")
	var waived store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/waive-shortfall", milestones[0].ID), nil, http.StatusOK, &waived)
	if waived.Status != domain.PaymentPaid || waived.WaivedAmount != 1000 {
		t.Fatalf("waived milestone = %+v", waived)
	}
	reopened := tc.deletePaymentRecord(partial.Payments[0].ID, "", http.StatusOK)
	if reopened.Status != domain.PaymentRequested || reopened.WaivedAmount != 0 || reopened.PaidAmount != 0 || reopened.ReceiptNo != "" || reopened.PaidRecordedAt != nil {
		t.Fatalf("milestone after deleting its only payment = %+v", reopened)
	}
}

func TestDeletingPaymentFromTransferReportReopensReport(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	_, milestones := tc.requestedMilestoneFor("陳先生", 30000)
	client := tc.anonymous()
	var view shareView
	client.do(http.MethodPost, "/api/share/"+milestones[0].ShareToken+"/transfer", transferInput(30000, "2026-12-01", "12345"), http.StatusCreated, &view)
	report := view.Payment.TransferReports[0]
	var recorded store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/record", report.ID),
		store.PaymentInput{PaidAmount: 3000, PaidOn: "2026-12-01", Method: store.PaymentMethodTransfer, AccountLast5: "12345"}, http.StatusOK, &recorded)
	if len(recorded.TransferReports) != 0 {
		t.Fatalf("recorded report should leave the pending list: %+v", recorded.TransferReports)
	}
	reopened := tc.deletePaymentRecord(recorded.Payments[0].ID, "", http.StatusOK)
	if len(reopened.TransferReports) != 1 || reopened.TransferReports[0].ID != report.ID || reopened.TransferReports[0].Amount != 30000 {
		t.Fatalf("transfer report after delete = %+v", reopened.TransferReports)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/record", report.ID),
		store.PaymentInput{PaidAmount: 30000, PaidOn: "2026-12-01"}, http.StatusOK, &recorded)
	if recorded.Status != domain.PaymentPaid {
		t.Fatalf("re-confirmed report = %+v", recorded)
	}
}

func TestPaymentInConfirmedSettlementCannotBeDeleted(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, record := tc.pendingSettlementCase()
	image, _ := signaturePNG(t)
	tc.anonymous().do(http.MethodPost, "/api/share/"+record.ShareToken+"/confirm", map[string]string{"name": "王小明", "signature": image}, http.StatusOK, nil)
	milestones := tc.milestones(caseID)
	var conflict errorResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/payment-records/%d/delete", milestones[0].Payments[0].ID), store.PaymentRecordDeleteInput{}, http.StatusConflict, &conflict)
	if conflict.Message != "業主已確認的結算單包含這筆收款，不能刪除" {
		t.Fatalf("conflict message = %q", conflict.Message)
	}

	*tc.clock = tc.clock.Add(time.Hour)
	later := tc.recordPayment(milestones[1].ID, 4000, "2026-12-01", "")
	reopened := tc.deletePaymentRecord(later.Payments[0].ID, "", http.StatusOK)
	if reopened.PaidAmount != 0 {
		t.Fatalf("payment recorded after the settlement should be deletable: %+v", reopened)
	}
}
