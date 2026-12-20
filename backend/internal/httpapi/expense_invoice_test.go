package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestExpenseInvoiceNoMustBeAUniformInvoice(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	expense := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-10", Payee: "冠軍建材", Amount: 10500, Paid: true, PaidOn: "2026-11-10", InvoiceNo: " ab 12345678 "})
	if expense.InvoiceNo != "AB-12345678" {
		t.Fatalf("invoice no = %q, want canonical uniform invoice", expense.InvoiceNo)
	}
	update := expense.ExpenseInput
	update.InvoiceNo = ""
	var updated store.Expense
	tc.do(http.MethodPut, fmt.Sprintf("/api/expenses/%d", expense.ID), update, http.StatusOK, &updated)
	if updated.InvoiceNo != "" {
		t.Fatalf("invoice no = %q, want cleared", updated.InvoiceNo)
	}
	update.InvoiceNo = "AB-1234567"
	var failure errorResponse
	tc.do(http.MethodPut, fmt.Sprintf("/api/expenses/%d", expense.ID), update, http.StatusBadRequest, &failure)
	if failure.Message != messages["input invoice number must be 2 letters and 8 digits"] || failure.Message == "" {
		t.Fatalf("message = %q, want the zh-TW invoice format message", failure.Message)
	}
	update.InvoiceNo = strings.Repeat("號", 31)
	tc.do(http.MethodPut, fmt.Sprintf("/api/expenses/%d", expense.ID), update, http.StatusBadRequest, nil)
	var listed []store.Expense
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/expenses", caseID), nil, http.StatusOK, &listed)
	if len(listed) != 1 || listed[0].InvoiceNo != "" {
		t.Fatalf("listed = %+v", listed)
	}
}

func TestTaxPeriodReportListsInputInvoicesByExpenseDate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	chen := tc.newCase("陳宅")
	milestones := tc.setMilestones(chen, 21000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[0].ID), store.PaymentInput{PaidAmount: 21000, PaidOn: "2026-11-05", ReceiptNo: "AB-12345678"}, http.StatusOK, nil)

	tc.addExpense(chen, store.ExpenseInput{SpentOn: "2026-12-31", Payee: "冠軍建材", Amount: 10500, Paid: false, InvoiceNo: "CD-11111111"})
	tc.addExpense(chen, store.ExpenseInput{SpentOn: "2026-11-02", Payee: "=家電行", Amount: 31500, Paid: true, PaidOn: "2026-12-01", Reimbursable: true, InvoiceNo: "EF-22222222"})
	tc.addExpense(chen, store.ExpenseInput{SpentOn: "2026-11-03", Payee: "阿明", Amount: 50000, Paid: true, PaidOn: "2026-11-03"})
	tc.addExpense(chen, store.ExpenseInput{SpentOn: "2026-10-31", Payee: "冠軍建材", Amount: 2100, Paid: true, PaidOn: "2026-11-01", InvoiceNo: "GH-33333333"})
	tc.addExpense(chen, store.ExpenseInput{SpentOn: "2027-01-01", Payee: "冠軍建材", Amount: 2100, Paid: false, InvoiceNo: "GH-44444444"})

	var report store.TaxPeriodReport
	tc.do(http.MethodGet, "/api/reports/tax-period?period=2026-11", nil, http.StatusOK, &report)
	if len(report.Inputs) != 2 {
		t.Fatalf("inputs = %+v, want the two invoiced expenses dated in the period", report.Inputs)
	}
	advance, unpaid := report.Inputs[0], report.Inputs[1]
	if advance.SpentOn != "2026-11-02" || advance.CaseID != chen || advance.CaseName != "陳宅" || advance.Payee != "=家電行" || !advance.Advance ||
		advance.InvoiceNo != "EF-22222222" || advance.Amount != 31500 || advance.Net != 30000 || advance.Tax != 1500 {
		t.Fatalf("advance input = %+v", advance)
	}
	if unpaid.SpentOn != "2026-12-31" || unpaid.Advance || unpaid.Net != 10000 || unpaid.Tax != 500 {
		t.Fatalf("unpaid input = %+v", unpaid)
	}
	if report.InputTotals != (store.TaxPeriodTotals{Count: 2, Amount: 42000, Net: 40000, Tax: 2000}) {
		t.Fatalf("input totals = %+v", report.InputTotals)
	}
	if report.Totals.Tax != 1000 || report.EstimatedTax != -1000 {
		t.Fatalf("output tax %d, estimated %d, want 1000 − 2000 = −1000", report.Totals.Tax, report.EstimatedTax)
	}

	rows := tc.downloadCSV("/api/reports/tax-period.csv?period=2026-11", `filename="tax-period-2026-11.csv"`)
	want := [][]string{
		{"支出日", "案件", "付款對象", "發票號碼", "含稅金額", "未稅金額", "稅額"},
		{"2026-11-02", "陳宅", "'=家電行（代墊）", "EF-22222222", "31500", "30000", "1500"},
		{"2026-12-31", "陳宅", "冠軍建材", "CD-11111111", "10500", "10000", "500"},
		{"合計", "", "", "2 筆", "42000", "40000", "2000"},
		{"", "", "", "", "", "", ""},
		{"估計留抵", "", "", "銷項淨稅額 − 進項稅額", "", "", "1000"},
	}
	if got := rows[len(rows)-len(want):]; fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("input rows =\n%v\nwant\n%v", got, want)
	}

	var september store.TaxPeriodReport
	tc.do(http.MethodGet, "/api/reports/tax-period?period=2026-09", nil, http.StatusOK, &september)
	if len(september.Inputs) != 1 || september.Inputs[0].InvoiceNo != "GH-33333333" || september.EstimatedTax != -100 {
		t.Fatalf("september = %+v", september)
	}
}
