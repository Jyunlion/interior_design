package httpapi

import (
	"encoding/csv"
	"net/http"
	"strconv"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

var (
	annualMonthHeader  = []string{"月份", "收款", "已付支出", "現金毛利", "其中代墊款收回", "其中幫業主代墊", "工作室開銷", "扣掉工作室開銷後"}
	annualMethodHeader = []string{"收款方式", "筆數", "金額"}
	annualCaseHeader   = []string{"案件", "合約金額（含稅）", "本年收款", "本年已付支出", "本年現金毛利", "支出記錄"}
)

func (a *api) exportAnnualSummary(w http.ResponseWriter, r *http.Request) {
	summary, err := a.store.AnnualSummary(r.Context(), r.URL.Query().Get("year"))
	if err != nil {
		writeStoreError(w, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="annual-`+summary.Year+`.csv"`)
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write([]byte("\xef\xbb\xbf"))
	writer := csv.NewWriter(w)
	writeAnnualMonths(writer, summary)
	_ = writeAnnualRow(writer)
	writeAnnualMethods(writer, summary)
	_ = writeAnnualRow(writer)
	writeAnnualCases(writer, summary)
	writer.Flush()
}

func writeAnnualRow(writer *csv.Writer, fields ...string) error {
	row := make([]string, len(annualMonthHeader))
	copy(row, fields)
	return writer.Write(row)
}

func csvMoney(amount int64) string {
	return strconv.FormatInt(amount, 10)
}

func writeAnnualMonths(writer *csv.Writer, summary store.AnnualSummary) {
	_ = writeAnnualRow(writer, annualMonthHeader...)
	for _, month := range summary.Months {
		_ = writeAnnualRow(writer, month.Month, csvMoney(month.Received), csvMoney(month.Spent), csvMoney(month.Net), csvMoney(month.AdvanceIn), csvMoney(month.AdvanceOut), csvMoney(month.StudioCosts), csvMoney(month.AfterStudioCosts))
	}
	_ = writeAnnualRow(writer, summary.Year+" 合計", csvMoney(summary.Received), csvMoney(summary.Spent), csvMoney(summary.Net), csvMoney(summary.AdvanceIn), csvMoney(summary.AdvanceOut), csvMoney(summary.StudioCosts), csvMoney(summary.AfterStudioCosts))
}

func writeAnnualMethods(writer *csv.Writer, summary store.AnnualSummary) {
	_ = writeAnnualRow(writer, annualMethodHeader...)
	count := 0
	for _, total := range summary.ReceivedByMethod {
		label, ok := paymentMethodLabels[total.Method]
		if !ok {
			label = "未記錄"
		}
		count += total.Count
		_ = writeAnnualRow(writer, label, strconv.Itoa(total.Count), csvMoney(total.Amount))
	}
	_ = writeAnnualRow(writer, "合計", strconv.Itoa(count), csvMoney(summary.Received))
}

func writeAnnualCases(writer *csv.Writer, summary store.AnnualSummary) {
	_ = writeAnnualRow(writer, annualCaseHeader...)
	var contracts int64
	for _, c := range summary.Cases {
		contracts += c.ContractTotal
		_ = writeAnnualRow(writer, spreadsheetSafe(c.CaseName), csvMoney(c.ContractTotal), csvMoney(c.Received), csvMoney(c.Spent), csvMoney(c.Net), annualCostRecord(c))
	}
	_ = writeAnnualRow(writer, "合計", csvMoney(contracts), csvMoney(summary.Received), csvMoney(summary.Spent), csvMoney(summary.Net))
}

func annualCostRecord(c store.AnnualCase) string {
	if !c.Accepted {
		return ""
	}
	return costRecordLabel(c.CostsIncomplete)
}
