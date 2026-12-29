package httpapi

import (
	"encoding/csv"
	"net/http"
	"strconv"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

var acceptedMarginsHeader = []string{"案件", "驗收日", "合約", "預估成本", "實際支出", "報價毛利", "實際毛利", "備註", "支出記錄", "還沒記的先算"}

func (a *api) exportAcceptedMargins(w http.ResponseWriter, r *http.Request) {
	month := r.URL.Query().Get("month")
	cases, err := a.store.AcceptedCasesInMonth(r.Context(), month)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="accepted-margins-`+month+`.csv"`)
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write([]byte("\xef\xbb\xbf"))
	writer := csv.NewWriter(w)
	_ = writer.Write(acceptedMarginsHeader)
	for _, c := range cases {
		_ = writer.Write(acceptedMarginRow(c))
	}
	writer.Flush()
}

func costRecordLabel(incomplete bool) string {
	if incomplete {
		return "還沒記齊"
	}
	return "已記齊"
}

func acceptedMarginRow(c store.ReportAcceptedCase) []string {
	money := func(amount int64) string { return strconv.FormatInt(amount, 10) }
	estimatedCost, estimatedMargin, note := "", "", ""
	revenue := c.ContractTotal - c.ContractTax
	counted := max(c.ExpenseTotal, c.FinishedCost)
	switch {
	case c.EstimatedCost == 0 && c.MissingCostItems > 0:
		note = "報價沒填成本"
	case c.MissingCostItems > 0:
		note = strconv.Itoa(c.MissingCostItems) + " 項沒填成本"
	}
	if c.EstimatedCost > 0 {
		estimatedCost, estimatedMargin = money(c.EstimatedCost), money(revenue-c.EstimatedCost)
	}
	return []string{
		spreadsheetSafe(c.CaseName),
		c.AcceptedOn,
		money(c.ContractTotal),
		estimatedCost,
		money(c.ExpenseTotal),
		estimatedMargin,
		money(revenue - counted),
		note,
		costRecordLabel(c.CostsIncomplete),
		money(counted - c.ExpenseTotal),
	}
}
