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
	if first.CaseID != chen || first.CaseName != "陳宅" || first.Name != chenMilestones[0].Name || first.ReceiptNo != "AB-12345678" || first.Amount != 105000 || first.Net != 100000 || first.Tax != 5000 {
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
		{"2026-11-01", "陳宅", chenMilestones[0].Name, "AB-12345678", "105000", "100000", "5000"},
		{"2026-11-15", "'=林宅", linMilestones[0].Name, "CD-87654321", "21000", "20000", "1000"},
		{"2026-12-31", "陳宅", chenMilestones[1].Name, "AB-12345679", "100000", "95238", "4762"},
		{"合計", "", "", "3 筆", "226000", "215238", "10762"},
		{"", "", "", "", "", "", ""},
		{"進項發票", "", "", "", "", "", ""},
		{"支出日", "案件", "付款對象", "發票號碼", "含稅金額", "未稅金額", "稅額"},
		{"合計", "", "", "0 筆", "0", "0", "0"},
		{"", "", "", "", "", "", ""},
		{"估計應納", "", "", "銷項稅額 − 進項稅額", "", "", "10762"},
	}
	if fmt.Sprint(rows) != fmt.Sprint(want) {
		t.Fatalf("rows =\n%v\nwant\n%v", rows, want)
	}
	if empty := tc.downloadCSV("/api/reports/tax-period.csv?period=2025-01", `filename="tax-period-2025-01.csv"`); len(empty) != 8 || empty[1][4] != "0" || empty[7][6] != "0" {
		t.Fatalf("empty period rows = %v, want header and zero totals", empty)
	}
}
