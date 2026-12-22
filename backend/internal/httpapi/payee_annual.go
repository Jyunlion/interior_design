package httpapi

import (
	"encoding/csv"
	"net/http"
	"strconv"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

var (
	payeeSummaryHeader = []string{"付款對象", "其他寫法", "工種", "已付總額", "筆數", "單筆超過 2 萬筆數", "其中代墊", ""}
	payeeDetailHeader  = []string{"付款對象", "付款日", "案件", "支出記錄的付款對象", "工種", "備註", "金額", "代墊"}
)

func (a *api) payeeAnnual(w http.ResponseWriter, r *http.Request) {
	payees, err := a.store.PayeeAnnual(r.Context(), r.URL.Query().Get("year"))
	respond(w, http.StatusOK, payees, err)
}

func (a *api) exportPayeeAnnual(w http.ResponseWriter, r *http.Request) {
	payees, err := a.store.PayeeAnnual(r.Context(), r.URL.Query().Get("year"))
	if err != nil {
		writeStoreError(w, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="payees-`+payees.Year+`.csv"`)
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write([]byte("\xef\xbb\xbf"))
	writer := csv.NewWriter(w)
	writePayeeSummary(writer, payees)
	_ = writer.Write(make([]string, len(payeeDetailHeader)))
	writePayeeDetails(writer, payees)
	writer.Flush()
}

func safeJoined(values []string) string {
	safe := make([]string, len(values))
	for i, value := range values {
		safe[i] = spreadsheetSafe(value)
	}
	return strings.Join(safe, "、")
}

func writePayeeSummary(writer *csv.Writer, payees store.PayeeAnnual) {
	_ = writer.Write(payeeSummaryHeader)
	for _, row := range payees.Payees {
		_ = writer.Write([]string{spreadsheetSafe(row.Name), safeJoined(row.Aliases), safeJoined(row.Trades), csvMoney(row.Paid), strconv.Itoa(row.Count), strconv.Itoa(row.LargeCount), csvMoney(row.Advance), ""})
	}
	_ = writer.Write([]string{payees.Year + " 合計", "", "", csvMoney(payees.Paid), strconv.Itoa(payees.Count), strconv.Itoa(payees.LargeCount), csvMoney(payees.Advance), ""})
}

func writePayeeDetails(writer *csv.Writer, payees store.PayeeAnnual) {
	_ = writer.Write(payeeDetailHeader)
	for _, row := range payees.Payees {
		for _, e := range row.Expenses {
			advance := ""
			if e.Advance {
				advance = "是"
			}
			_ = writer.Write([]string{spreadsheetSafe(row.Name), e.PaidOn, spreadsheetSafe(e.CaseName), spreadsheetSafe(e.Payee), spreadsheetSafe(e.Trade), spreadsheetSafe(e.Note), csvMoney(e.Amount), advance})
		}
	}
}
