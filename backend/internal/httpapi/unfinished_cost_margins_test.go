package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestEveryReportSaysWhenAnAcceptedCaseStillMissesExpenses(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 11, 10, 2, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.caseWithCostedQuote(marginItem("水電", "全室配線", 1000, 260000, 160000), marginItem("木作", "櫃子", 1000, 140000, 90000))
	spend := func(trade string, amount int64) {
		tc.t.Helper()
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", caseID), store.ExpenseInput{SpentOn: "2026-11-10", Payee: trade, Trade: trade, Amount: amount, Paid: true, PaidOn: "2026-11-10"}, http.StatusCreated, nil)
	}
	annualCase := func() (store.AnnualCase, []string) {
		tc.t.Helper()
		var summary store.AnnualSummary
		tc.do(http.MethodGet, "/api/reports/annual?year=2026", nil, http.StatusOK, &summary)
		rows := tc.downloadCSV("/api/reports/annual.csv?year=2026", `filename="annual-2026.csv"`)
		return summary.Cases[0], rows[len(rows)-2]
	}
	spend("水電", 180000)

	if building, row := annualCase(); building.CostsIncomplete || row[5] != "" {
		t.Errorf("a case still being built = %+v, csv %q, want no word about its expenses", building, row)
	}

	tc.acceptCase(caseID)
	margin := tc.receivables().Margins[0]
	accepted := tc.monthlyReport("2026-11").AcceptedCases[0]
	if margin.FinishedCost != 270000 || accepted.FinishedCost != margin.FinishedCost || !accepted.CostsIncomplete {
		t.Errorf("monthly report = %+v, money page = %+v, want both to count the unrecorded woodwork at its quoted cost", accepted, margin)
	}
	if missing, row := annualCase(); !missing.CostsIncomplete || missing.Net != -180000 || row[5] != "還沒記齊" {
		t.Errorf("annual case = %+v, csv %q, want the expenses marked as not all recorded", missing, row)
	}

	spend("木作", 70000)
	if accepted := tc.monthlyReport("2026-11").AcceptedCases[0]; accepted.CostsIncomplete || accepted.FinishedCost != 250000 || accepted.ExpenseTotal != 250000 {
		t.Errorf("monthly report once everything is recorded = %+v", accepted)
	}
	if recorded, row := annualCase(); recorded.CostsIncomplete || row[5] != "已記齊" {
		t.Errorf("annual case once everything is recorded = %+v, csv %q", recorded, row)
	}
}
