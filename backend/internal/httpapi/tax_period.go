package httpapi

import (
	"encoding/csv"
	"net/http"
	"strconv"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

var (
	taxPeriodHeader       = []string{"收款日", "案件", "款項", "發票號碼", "含稅金額", "未稅金額", "稅額"}
	taxPeriodInputHeader  = []string{"支出日", "案件", "付款對象", "發票號碼", "含稅金額", "未稅金額", "稅額"}
	taxPeriodRefundHeader = []string{"退款日", "案件", "項目", "折讓證明單號", "原發票號碼", "提醒", "含稅金額", "未稅金額", "稅額"}
	taxPeriodBlankRow     = make([]string, len(taxPeriodHeader))
)

func (a *api) loadTaxPeriodReport(r *http.Request) (store.TaxPeriodReport, error) {
	start, err := store.ParseTaxPeriod(r.URL.Query().Get("period"))
	if err != nil {
		return store.TaxPeriodReport{}, err
	}
	return a.store.TaxPeriodReport(r.Context(), start)
}

func (a *api) taxPeriodReport(w http.ResponseWriter, r *http.Request) {
	report, err := a.loadTaxPeriodReport(r)
	respond(w, http.StatusOK, report, err)
}

func (a *api) exportTaxPeriod(w http.ResponseWriter, r *http.Request) {
	report, err := a.loadTaxPeriodReport(r)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="tax-period-`+report.Period+`.csv"`)
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write([]byte("\xef\xbb\xbf"))
	writer := csv.NewWriter(w)
	_ = writer.Write(taxPeriodHeader)
	money := func(amount int64) string { return strconv.FormatInt(amount, 10) }
	for _, payment := range report.Invoiced {
		_ = writer.Write([]string{
			payment.PaidOn,
			spreadsheetSafe(payment.CaseName),
			spreadsheetSafe(payment.Name),
			spreadsheetSafe(payment.ReceiptNo),
			money(payment.Amount),
			money(payment.Net),
			money(payment.Tax),
		})
	}
	totalsRow := func(totals store.TaxPeriodTotals) []string {
		return []string{"合計", "", "", strconv.Itoa(totals.Count) + " 筆", money(totals.Amount), money(totals.Net), money(totals.Tax)}
	}
	_ = writer.Write(totalsRow(report.Totals))
	_ = writer.Write(taxPeriodBlankRow)
	_ = writer.Write(append([]string{store.TaxPeriodRefundSection}, taxPeriodBlankRow[1:]...))
	_ = writer.Write(taxPeriodRefundHeader)
	for _, refund := range report.Refunds {
		_ = writer.Write([]string{
			refund.RefundedOn,
			spreadsheetSafe(refund.CaseName),
			store.ClientRefundItem,
			spreadsheetSafe(refund.CreditNoteNo),
			spreadsheetSafe(refund.OriginalInvoiceNo),
			refundHint(refund),
			money(refund.Amount),
			money(refund.Net),
			money(refund.Tax),
		})
	}
	refundTotals := report.RefundTotals
	_ = writer.Write([]string{"合計", "", "", "", strconv.Itoa(refundTotals.Count) + " 筆", "", money(refundTotals.Amount), money(refundTotals.Net), money(refundTotals.Tax)})
	output := report.OutputTotals
	_ = writer.Write([]string{"銷項淨額", "", "", "已開發票 − 銷貨退回及折讓", money(output.Amount), money(output.Net), money(output.Tax)})
	_ = writer.Write(taxPeriodBlankRow)
	_ = writer.Write(append([]string{"進項發票"}, taxPeriodBlankRow[1:]...))
	_ = writer.Write(taxPeriodInputHeader)
	for _, input := range report.Inputs {
		payee := input.Payee
		if input.Advance {
			payee += "（代墊）"
		}
		_ = writer.Write([]string{
			input.SpentOn,
			spreadsheetSafe(input.CaseName),
			spreadsheetSafe(payee),
			spreadsheetSafe(input.InvoiceNo),
			money(input.Amount),
			money(input.Net),
			money(input.Tax),
		})
	}
	_ = writer.Write(totalsRow(report.InputTotals))
	_ = writer.Write(taxPeriodBlankRow)
	_ = writer.Write([]string{estimatedTaxLabel(report.EstimatedTax), "", "", "銷項淨稅額 − 進項稅額", "", "", money(abs(report.EstimatedTax))})
	writer.Flush()
}

func estimatedTaxLabel(estimated int64) string {
	if estimated < 0 {
		return "估計留抵"
	}
	return "估計應納"
}

func abs(amount int64) int64 {
	if amount < 0 {
		return -amount
	}
	return amount
}

func refundHint(refund store.TaxPeriodRefund) string {
	if refund.CreditNoteNo != "" {
		return ""
	}
	return store.TaxPeriodRefundHint
}
