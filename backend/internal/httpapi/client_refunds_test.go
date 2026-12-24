package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) recordRefund(caseID int64, input store.ClientRefundInput, wantStatus int) store.ClientRefund {
	tc.t.Helper()
	var refund store.ClientRefund
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/refunds", caseID), input, wantStatus, &refund)
	return refund
}

func (tc *testClient) overpaidCase() int64 {
	tc.t.Helper()
	caseID := tc.caseWithConfirmedQuote(100000)
	milestone := tc.setMilestones(caseID, 100000)[0]
	tc.recordPayment(milestone.ID, 100000, "2026-12-01", "")
	tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 1000, Method: store.PaymentMethodTransfer}, http.StatusConflict)
	tc.approvedChangeOrder(caseID, "取消壁紙", -1000, 10000)
	return caseID
}

func TestClientRefundValidatesAgainstOverpayment(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.overpaidCase()
	if overview := tc.settlementOverview(caseID); overview.Refundable != 10000 || overview.Current.DueNow != -10000 || len(overview.Refunds) != 0 {
		t.Fatalf("before refund: refundable %d dueNow %d refunds %v", overview.Refundable, overview.Current.DueNow, overview.Refunds)
	}
	bad := []store.ClientRefundInput{
		{RefundedOn: "2026-12-01", Amount: 0, Method: store.PaymentMethodTransfer},
		{RefundedOn: "2026-12-01", Amount: 100, Method: store.PaymentMethodCheck},
		{RefundedOn: "2026-12-01", Amount: 100, Method: store.PaymentMethodUnrecorded},
		{RefundedOn: "2026-12-02", Amount: 100, Method: store.PaymentMethodCash},
		{RefundedOn: "12/01", Amount: 100, Method: store.PaymentMethodCash},
		{RefundedOn: "2026-12-01", Amount: 100, Method: store.PaymentMethodCash, Note: strings.Repeat("字", 201)},
		{RefundedOn: "2026-12-01", Amount: 100, Method: store.PaymentMethodTransfer, AccountLast5: "1234"},
		{RefundedOn: "2026-12-01", Amount: 100, Method: store.PaymentMethodTransfer, AccountLast5: "123456"},
		{RefundedOn: "2026-12-01", Amount: 100, Method: store.PaymentMethodTransfer, AccountLast5: "12a45"},
		{RefundedOn: "2026-12-01", Amount: 100, Method: store.PaymentMethodCash, AccountLast5: "12345"},
	}
	for _, input := range bad {
		tc.recordRefund(caseID, input, http.StatusBadRequest)
	}
	tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 10001, Method: store.PaymentMethodCash}, http.StatusConflict)
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/cases/%d/refunds", caseID), store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 1, Method: store.PaymentMethodCash}, http.StatusUnauthorized, nil)
	tc.do(http.MethodPost, "/api/cases/999999/refunds", store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 1, Method: store.PaymentMethodCash}, http.StatusNotFound, nil)

	refund := tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 10000, Method: store.PaymentMethodCash, Note: " 現金交給業主 "}, http.StatusCreated)
	if refund.Amount != 10000 || refund.Note != "現金交給業主" || refund.CaseID != caseID {
		t.Fatalf("refund = %+v", refund)
	}
	tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 1, Method: store.PaymentMethodCash}, http.StatusConflict)
	if overview := tc.settlementOverview(caseID); overview.Refundable != 0 || overview.RefundedTotal != 10000 || len(overview.Refunds) != 1 {
		t.Fatalf("after full refund: %+v", overview)
	}
}

func TestClientRefundAfterConfirmedSettlementKeepsStatementLocked(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.overpaidCase()
	var record store.SettlementRecord
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &record)
	tc.anonymous().do(http.MethodPost, "/api/share/"+record.ShareToken+"/confirm", map[string]string{"name": "王小明"}, http.StatusOK, nil)

	created := tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 4000, Method: store.PaymentMethodTransfer, Note: "中信帳戶", AccountLast5: " 12345 "}, http.StatusCreated)
	tc.do(http.MethodPatch, fmt.Sprintf("/api/refunds/%d", created.ID), store.ClientRefundInvoiceInput{CreditNoteNo: "ZG-SECRET-1", OriginalInvoiceNo: "AB-55667788"}, http.StatusOK, nil)
	overview := tc.settlementOverview(caseID)
	if overview.Latest == nil || overview.Latest.Changed || overview.Latest.ConfirmedAt == nil {
		t.Fatalf("refund changed the confirmed settlement: %+v", overview.Latest)
	}
	if overview.Refundable != 6000 || overview.Latest.RefundedTotal != 4000 || len(overview.Latest.Refunds) != 1 || overview.Latest.Refunds[0].Note != "中信帳戶" {
		t.Fatalf("overview refunds: refundable %d latest %+v", overview.Refundable, overview.Latest)
	}

	view := tc.settlementShare(record.ShareToken)
	if view.Settlement == nil || view.Settlement.RefundedTotal != 4000 || len(view.Settlement.Refunds) != 1 {
		t.Fatalf("share settlement refunds = %+v", view.Settlement)
	}
	if status, body := tc.shareGet("/api/share/" + record.ShareToken); status != http.StatusOK || strings.Contains(body, "中信帳戶") || strings.Contains(body, "ZG-SECRET-1") || strings.Contains(body, "AB-55667788") {
		t.Fatalf("share settlement leaks the refund note: %d %s", status, body)
	}
	if got := view.Settlement.Refunds[0]; got.Note != "" || got.Amount != 4000 || got.Method != store.PaymentMethodTransfer || got.RefundedOn != "2026-12-01" || got.AccountLast5 != "12345" {
		t.Fatalf("client sees refund %+v", got)
	}
}

func TestClientRefundDeleteKeepsAudit(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.overpaidCase()
	refund := tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 3000, Method: store.PaymentMethodTransfer, AccountLast5: "67890"}, http.StatusCreated)
	path := fmt.Sprintf("/api/refunds/%d/delete", refund.ID)
	tc.do(http.MethodPost, path, store.ClientRefundDeleteInput{Reason: strings.Repeat("字", 101)}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, store.ClientRefundDeleteInput{Reason: "記錯金額"}, http.StatusNoContent, nil)
	tc.do(http.MethodPost, path, store.ClientRefundDeleteInput{}, http.StatusNotFound, nil)
	overview := tc.settlementOverview(caseID)
	if len(overview.Refunds) != 0 || overview.Refundable != 10000 || len(overview.DeletedRefunds) != 1 {
		t.Fatalf("after delete: %+v", overview)
	}
	if deleted := overview.DeletedRefunds[0]; deleted.RefundID != refund.ID || deleted.Amount != 3000 || deleted.Reason != "記錯金額" || deleted.Method != store.PaymentMethodTransfer || deleted.AccountLast5 != "67890" {
		t.Fatalf("deleted refund = %+v", deleted)
	}
}

func TestClientRefundCountsAsNegativeIncome(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.overpaidCase()
	refund := tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 6000, Method: store.PaymentMethodTransfer, Note: "退溢收"}, http.StatusCreated)

	overview := tc.receivables()
	if latest := overview.Months[len(overview.Months)-1]; latest.Received != overview.CollectedThisMonth {
		t.Fatalf("trend shows %d received this month, want %d after the refund", latest.Received, overview.CollectedThisMonth)
	}
	if overview.CollectedThisMonth != 94000 {
		t.Fatalf("collected this month = %d, want 94000", overview.CollectedThisMonth)
	}
	found := false
	for _, c := range overview.Collections {
		if c.RefundID == refund.ID {
			found = c.PaidAmount == -6000 && c.Name == store.ClientRefundItem && c.CaseID == caseID
		}
	}
	if !found {
		t.Fatalf("collections missing refund: %+v", overview.Collections)
	}
	for _, total := range overview.CollectedByMethod {
		if total.Method == store.PaymentMethodTransfer && total.Amount != -6000 {
			t.Fatalf("transfer total = %+v", total)
		}
	}

	rows := tc.downloadCSV("/api/ledger.csv?month=2026-12", `filename="ledger-2026-12.csv"`)
	refundRows := 0
	for _, row := range rows[1:] {
		if row[1] == "業主退款" {
			refundRows++
			if row[6] != "-6000" || row[7] != "已退" || row[4] != store.ClientRefundItem || row[8] != "退溢收" || row[11] != "匯款" || row[13] != "" {
				t.Fatalf("refund ledger row = %v", row)
			}
		}
	}
	if refundRows != 1 {
		t.Fatalf("ledger rows = %v", rows)
	}

	report := tc.monthlyReport("2026-12")
	if report.Received != 94000 || report.Refunded != 6000 || report.Net != 94000-report.Spent || report.UninvoicedTotal != 100000 {
		t.Fatalf("monthly received/refunded/net/uninvoiced = %d/%d/%d/%d", report.Received, report.Refunded, report.Net, report.UninvoicedTotal)
	}
	if len(report.Cases) != 1 || report.Cases[0].Received != 94000 {
		t.Fatalf("monthly cases = %+v", report.Cases)
	}

	var annual store.AnnualSummary
	tc.do(http.MethodGet, "/api/reports/annual?year=2026", nil, http.StatusOK, &annual)
	if annual.Received != 94000 {
		t.Fatalf("annual received = %d", annual.Received)
	}

	var export map[string]any
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if refunds, _ := export["clientRefunds"].([]any); len(refunds) != 1 {
		t.Fatalf("case export refunds = %v", export["clientRefunds"])
	}
}

func TestOpenOverpaymentShowsInCashFlowAndYearEnd(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.overpaidCase()
	tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 6000, Method: store.PaymentMethodCash}, http.StatusCreated)

	flow := tc.cashFlow("", http.StatusOK)
	var refundItems []store.CashFlowItem
	for _, week := range flow.Weeks {
		for _, item := range week.Items {
			if item.Kind == store.CashFlowRefund {
				refundItems = append(refundItems, item)
			}
		}
	}
	if len(refundItems) != 1 || refundItems[0].Amount != 4000 || refundItems[0].Direction != store.CashOut || refundItems[0].On != flow.Today || refundItems[0].CaseID != caseID {
		t.Fatalf("cash flow refund items = %+v", refundItems)
	}

	var check store.YearEndCheck
	tc.do(http.MethodGet, "/api/reports/year-end?year=2026", nil, http.StatusOK, &check)
	if check.OpenOverpayments.Count != 1 || check.OpenOverpayments.Amount != 4000 || check.OpenOverpayments.Items[0].CaseID != caseID {
		t.Fatalf("open overpayments = %+v", check.OpenOverpayments)
	}
	if check.Refunds.Count != 1 || check.Refunds.Amount != 6000 || check.Refunds.Items[0].Method != store.PaymentMethodCash {
		t.Fatalf("year-end refunds = %+v", check.Refunds)
	}

	tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 4000, Method: store.PaymentMethodCash}, http.StatusCreated)
	tc.do(http.MethodGet, "/api/reports/year-end?year=2026", nil, http.StatusOK, &check)
	if check.OpenOverpayments.Count != 0 {
		t.Fatalf("fully refunded case still open: %+v", check.OpenOverpayments)
	}
}

func TestClientRefundInvoiceNumbersValidationAndQuickPick(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.overpaidInvoicedCase("陳宅", "2026-11-02", "AB-12345678")
	refund := tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 1000, Method: store.PaymentMethodCash}, http.StatusCreated)
	if refund.CreditNoteNo != "" || refund.OriginalInvoiceNo != "" {
		t.Fatalf("new refund = %+v", refund)
	}
	path := fmt.Sprintf("/api/refunds/%d", refund.ID)
	tc.anonymous().do(http.MethodPatch, path, store.ClientRefundInvoiceInput{}, http.StatusUnauthorized, nil)
	tc.do(http.MethodPatch, "/api/refunds/999999", store.ClientRefundInvoiceInput{}, http.StatusNotFound, nil)
	tc.do(http.MethodPatch, path, store.ClientRefundInvoiceInput{CreditNoteNo: strings.Repeat("A", 31)}, http.StatusBadRequest, nil)
	tc.do(http.MethodPatch, path, store.ClientRefundInvoiceInput{OriginalInvoiceNo: strings.Repeat("A", 31)}, http.StatusBadRequest, nil)
	tc.do(http.MethodPatch, path, map[string]string{"note": "x"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPatch, path, store.ClientRefundInvoiceInput{CreditNoteNo: "ZG-1"}, http.StatusOK, &refund)
	overview := tc.settlementOverview(caseID)
	if len(overview.Refunds) != 1 || overview.Refunds[0].CreditNoteNo != "ZG-1" || fmt.Sprint(overview.InvoiceNumbers) != "[AB-12345678]" {
		t.Fatalf("overview = refunds %+v invoices %v", overview.Refunds, overview.InvoiceNumbers)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/refunds/%d/delete", refund.ID), store.ClientRefundDeleteInput{}, http.StatusNoContent, nil)
	deleted := tc.settlementOverview(caseID).DeletedRefunds
	if len(deleted) != 1 || deleted[0].CreditNoteNo != "ZG-1" {
		t.Fatalf("deleted = %+v", deleted)
	}
}
