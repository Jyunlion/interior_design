package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestTaxPeriodReportListsInvoicedPaymentsWithNetAndTax(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/reports/tax-period?period=2026-11", nil, http.StatusUnauthorized, nil)
	tc.anonymous().do(http.MethodGet, "/api/reports/tax-period.csv?period=2026-11", nil, http.StatusUnauthorized, nil)
	tc.login()
	for _, bad := range []string{"", "2026-12", "2026-13", "11-2026"} {
		tc.do(http.MethodGet, "/api/reports/tax-period?period="+bad, nil, http.StatusBadRequest, nil)
		tc.do(http.MethodGet, "/api/reports/tax-period.csv?period="+bad, nil, http.StatusBadRequest, nil)
	}

	chen := tc.newCase("陳宅")
	lin := tc.newCase("=林宅")
	chenMilestones := tc.setMilestones(chen, 105000, 100000, 50000, 40000, 30000)
	linMilestones := tc.setMilestones(lin, 21000, 9000)
	paid := func(id int64, input store.PaymentInput) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", id), input, http.StatusOK, nil)
	}
	paid(chenMilestones[0].ID, store.PaymentInput{PaidAmount: 105000, PaidOn: "2026-11-01", ReceiptNo: "AB-12345678"})
	paid(chenMilestones[1].ID, store.PaymentInput{PaidAmount: 100000, PaidOn: "2026-12-31", ReceiptNo: "AB-12345679"})
	paid(chenMilestones[2].ID, store.PaymentInput{PaidAmount: 50000, PaidOn: "2026-10-31", ReceiptNo: "AB-11111111"})
	paid(chenMilestones[3].ID, store.PaymentInput{PaidAmount: 40000, PaidOn: "2027-01-01", ReceiptNo: "AB-22222222"})
	paid(chenMilestones[4].ID, store.PaymentInput{PaidAmount: 30000, PaidOn: "2026-12-10"})
	paid(linMilestones[0].ID, store.PaymentInput{PaidAmount: 21000, PaidOn: "2026-11-15", ReceiptNo: "CD-87654321"})
	paid(linMilestones[1].ID, store.PaymentInput{PaidAmount: 9000, PaidOn: "2026-11-20"})
	for _, payment := range tc.uninvoiced("") {
		if payment.Amount == 9000 {
			tc.do(http.MethodPut, fmt.Sprintf("/api/payment-records/%d", payment.PaymentID), store.PaymentRecordUpdateInput{InvoiceNotNeeded: true}, http.StatusOK, nil)
		}
	}

	var report store.TaxPeriodReport
	tc.do(http.MethodGet, "/api/reports/tax-period?period=2026-11", nil, http.StatusOK, &report)
	if report.Period != "2026-11" || report.From != "2026-11-01" || report.To != "2026-12-31" || report.IssuesInvoices {
		t.Fatalf("report head = %+v", report)
	}
	wantDays := []string{"2026-11-01", "2026-11-15", "2026-12-31"}
	if len(report.Invoiced) != len(wantDays) {
		t.Fatalf("invoiced = %+v, want %d in the period", report.Invoiced, len(wantDays))
	}
	for i, payment := range report.Invoiced {
		if payment.PaidOn != wantDays[i] {
			t.Fatalf("invoiced[%d] = %+v, want paid on %s", i, payment, wantDays[i])
		}
	}
	first := report.Invoiced[0]
	if first.CaseID != chen || first.CaseName != "陳宅" || first.Name != chenMilestones[0].Label || first.ReceiptNo != "AB-12345678" || first.Amount != 105000 || first.Net != 100000 || first.Tax != 5000 {
		t.Fatalf("first = %+v", first)
	}
	if last := report.Invoiced[2]; last.Net != 95238 || last.Tax != 4762 {
		t.Fatalf("last = %+v, want 100000 split as 95238 + 4762", last)
	}
	if report.Totals != (store.TaxPeriodTotals{Count: 3, Amount: 226000, Net: 215238, Tax: 10762}) {
		t.Fatalf("totals = %+v", report.Totals)
	}
	if report.UninvoicedCount != 1 || report.UninvoicedTotal != 30000 {
		t.Fatalf("uninvoiced = %d / %d, want only the payment not marked invoice-not-needed", report.UninvoicedCount, report.UninvoicedTotal)
	}

	tc.do(http.MethodPut, "/api/studio", store.Studio{IssuesInvoices: true, TargetMarginPercent: 20}, http.StatusOK, nil)
	var september store.TaxPeriodReport
	tc.do(http.MethodGet, "/api/reports/tax-period?period=2026-09", nil, http.StatusOK, &september)
	if !september.IssuesInvoices || len(september.Invoiced) != 1 || september.Invoiced[0].ReceiptNo != "AB-11111111" || september.To != "2026-10-31" {
		t.Fatalf("september = %+v", september)
	}

	rows := tc.downloadCSV("/api/reports/tax-period.csv?period=2026-11", `filename="tax-period-2026-11.csv"`)
	want := [][]string{
		{"收款日", "案件", "款項", "發票號碼", "含稅金額", "未稅金額", "稅額"},
		{"2026-11-01", "陳宅", chenMilestones[0].Label, "AB-12345678", "105000", "100000", "5000"},
		{"2026-11-15", "'=林宅", linMilestones[0].Label, "CD-87654321", "21000", "20000", "1000"},
		{"2026-12-31", "陳宅", chenMilestones[1].Label, "AB-12345679", "100000", "95238", "4762"},
		{"合計", "", "", "3 筆", "226000", "215238", "10762"},
		{"", "", "", "", "", "", ""},
		{"銷貨退回及折讓", "", "", "", "", "", ""},
		{"退款日", "案件", "項目", "折讓證明單號", "原發票號碼", "提醒", "含稅金額", "未稅金額", "稅額"},
		{"合計", "", "", "", "0 筆", "", "0", "0", "0"},
		{"銷項淨額", "", "", "已開發票 − 銷貨退回及折讓", "226000", "215238", "10762"},
		{"", "", "", "", "", "", ""},
		{"進項發票", "", "", "", "", "", ""},
		{"支出日", "案件", "付款對象", "發票號碼", "含稅金額", "未稅金額", "稅額"},
		{"合計", "", "", "0 筆", "0", "0", "0"},
		{"", "", "", "", "", "", ""},
		{"估計應納", "", "", "銷項淨稅額 − 進項稅額", "", "", "10762"},
	}
	if fmt.Sprint(rows) != fmt.Sprint(want) {
		t.Fatalf("rows =\n%v\nwant\n%v", rows, want)
	}
	if empty := tc.downloadCSV("/api/reports/tax-period.csv?period=2025-01", `filename="tax-period-2025-01.csv"`); len(empty) != 13 || empty[1][4] != "0" || empty[12][6] != "0" {
		t.Fatalf("empty period rows = %v, want header and zero totals", empty)
	}
}

func (tc *testClient) overpaidInvoicedCase(name, paidOn, receiptNo string) int64 {
	tc.t.Helper()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), map[string]any{"name": name}, http.StatusOK, nil)
	milestone := tc.setMilestones(caseID, 100000)[0]
	tc.recordPayment(milestone.ID, 100000, paidOn, receiptNo)
	tc.approvedChangeOrder(caseID, "取消壁紙", -1000, 10000)
	return caseID
}

func TestTaxPeriodReportSubtractsRefundsOnInvoicedCases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	chen := tc.overpaidInvoicedCase("=陳宅", "2026-11-02", "AB-12345678")
	lin := tc.overpaidInvoicedCase("林宅", "2026-11-03", "")
	tc.recordRefund(chen, store.ClientRefundInput{RefundedOn: "2026-10-31", Amount: 1000, Method: store.PaymentMethodTransfer}, http.StatusCreated)
	refund := tc.recordRefund(chen, store.ClientRefundInput{RefundedOn: "2026-11-20", Amount: 7000, Method: store.PaymentMethodTransfer}, http.StatusCreated)
	tc.recordRefund(lin, store.ClientRefundInput{RefundedOn: "2026-11-21", Amount: 2000, Method: store.PaymentMethodCash}, http.StatusCreated)

	var report store.TaxPeriodReport
	tc.do(http.MethodGet, "/api/reports/tax-period?period=2026-11", nil, http.StatusOK, &report)
	want := []store.TaxPeriodRefund{{RefundID: refund.ID, CaseID: chen, CaseName: "=陳宅", RefundedOn: "2026-11-20", Amount: 7000, Net: 6667, Tax: 333}}
	if fmt.Sprint(report.Refunds) != fmt.Sprint(want) {
		t.Fatalf("refunds = %+v, want only the in-period refund on the invoiced case", report.Refunds)
	}
	if report.RefundTotals != (store.TaxPeriodTotals{Count: 1, Amount: 7000, Net: 6667, Tax: 333}) {
		t.Fatalf("refund totals = %+v", report.RefundTotals)
	}
	if report.Totals != (store.TaxPeriodTotals{Count: 1, Amount: 100000, Net: 95238, Tax: 4762}) {
		t.Fatalf("totals = %+v", report.Totals)
	}
	if report.OutputTotals != (store.TaxPeriodTotals{Count: 1, Amount: 93000, Net: 88571, Tax: 4429}) || report.EstimatedTax != 4429 {
		t.Fatalf("output totals = %+v estimated %d, want income minus refunds", report.OutputTotals, report.EstimatedTax)
	}

	var september store.TaxPeriodReport
	tc.do(http.MethodGet, "/api/reports/tax-period?period=2026-09", nil, http.StatusOK, &september)
	if len(september.Refunds) != 1 || september.OutputTotals.Amount != -1000 || september.EstimatedTax != -48 {
		t.Fatalf("september = %+v, want the earlier refund on its own date", september)
	}

	rows := tc.downloadCSV("/api/reports/tax-period.csv?period=2026-11", `filename="tax-period-2026-11.csv"`)
	wantRows := [][]string{
		{"銷貨退回及折讓", "", "", "", "", "", ""},
		{"退款日", "案件", "項目", "折讓證明單號", "原發票號碼", "提醒", "含稅金額", "未稅金額", "稅額"},
		{"2026-11-20", "'=陳宅", store.ClientRefundItem, "", "", "記得開立折讓證明單", "7000", "6667", "333"},
		{"合計", "", "", "", "1 筆", "", "7000", "6667", "333"},
		{"銷項淨額", "", "", "已開發票 − 銷貨退回及折讓", "93000", "88571", "4429"},
	}
	if got := rows[4:9]; fmt.Sprint(got) != fmt.Sprint(wantRows) {
		t.Fatalf("refund rows =\n%v\nwant\n%v", got, wantRows)
	}
	if last := rows[len(rows)-1]; last[0] != "估計應納" || last[6] != "4429" {
		t.Fatalf("estimated row = %v", last)
	}

	var check store.YearEndCheck
	tc.do(http.MethodGet, "/api/reports/year-end?year=2026", nil, http.StatusOK, &check)
	novemberPeriod := check.Periods[len(check.Periods)-1]
	if novemberPeriod.Period != "2026-11" || novemberPeriod.RefundCount != 1 || novemberPeriod.RefundAmount != 7000 || novemberPeriod.RefundTax != 333 || novemberPeriod.EstimatedTax != report.EstimatedTax {
		t.Fatalf("year-end period = %+v, want the same refunds as the tax report", novemberPeriod)
	}
	if check.Refunds.Count != 3 {
		t.Fatalf("year-end refunds = %+v, want every refund listed", check.Refunds)
	}
}

func TestTaxPeriodReportShowsCreditNoteAndOriginalInvoice(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	chen := tc.overpaidInvoicedCase("陳宅", "2026-11-02", "AB-12345678")
	refund := tc.recordRefund(chen, store.ClientRefundInput{RefundedOn: "2026-11-20", Amount: 7000, Method: store.PaymentMethodTransfer}, http.StatusCreated)
	path := fmt.Sprintf("/api/refunds/%d", refund.ID)
	tc.do(http.MethodPatch, path, store.ClientRefundInvoiceInput{CreditNoteNo: " ZG-0001 ", OriginalInvoiceNo: "ab12345678"}, http.StatusOK, &refund)
	if refund.CreditNoteNo != "ZG-0001" || refund.OriginalInvoiceNo != "AB-12345678" {
		t.Fatalf("updated refund = %+v", refund)
	}

	var report store.TaxPeriodReport
	tc.do(http.MethodGet, "/api/reports/tax-period?period=2026-11", nil, http.StatusOK, &report)
	if len(report.Refunds) != 1 || report.Refunds[0].CreditNoteNo != "ZG-0001" || report.Refunds[0].OriginalInvoiceNo != "AB-12345678" {
		t.Fatalf("report refunds = %+v", report.Refunds)
	}
	rows := tc.downloadCSV("/api/reports/tax-period.csv?period=2026-11", `filename="tax-period-2026-11.csv"`)
	wantRow := []string{"2026-11-20", "陳宅", store.ClientRefundItem, "ZG-0001", "AB-12345678", "", "7000", "6667", "333"}
	if got := rows[6]; fmt.Sprint(got) != fmt.Sprint(wantRow) {
		t.Fatalf("refund csv row = %v, want %v", got, wantRow)
	}

	tc.do(http.MethodPatch, path, store.ClientRefundInvoiceInput{}, http.StatusOK, &refund)
	if refund.CreditNoteNo != "" || refund.OriginalInvoiceNo != "" {
		t.Fatalf("cleared refund = %+v", refund)
	}
}
