package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type annualFixture struct {
	contractCase int64
	expenseCase  int64
}

func (tc *testClient) annualFixture() annualFixture {
	tc.t.Helper()
	paid := func(id int64, input store.PaymentInput) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", id), input, http.StatusOK, nil)
	}
	expense := func(caseID int64, input store.ExpenseInput) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", caseID), input, http.StatusCreated, nil)
	}
	contractCase := tc.caseWithConfirmedQuote(100000)
	tc.approvedChangeOrder(contractCase, "加做書櫃", 1000, 12000)
	milestones := tc.setMilestones(contractCase, 10000, 20000, 30000, 40000)
	paid(milestones[0].ID, store.PaymentInput{PaidAmount: 10000, PaidOn: "2025-12-31", Method: store.PaymentMethodCash})
	paid(milestones[1].ID, store.PaymentInput{PaidAmount: 20000, PaidOn: "2026-01-01", Method: store.PaymentMethodTransfer})
	paid(milestones[2].ID, store.PaymentInput{PaidAmount: 30000, PaidOn: "2026-03-15", Method: store.PaymentMethodTransfer})
	paid(milestones[3].ID, store.PaymentInput{PaidAmount: 40000, PaidOn: "2026-12-01", Method: store.PaymentMethodCash})
	expense(contractCase, store.ExpenseInput{SpentOn: "2026-03-01", Payee: "陳師傅", Amount: 5000, Paid: true, PaidOn: "2026-03-31"})

	expenseCase := tc.newCase("=林宅")
	expense(expenseCase, store.ExpenseInput{SpentOn: "2025-12-20", Payee: "冠軍建材", Amount: 7000, Paid: true, PaidOn: "2026-02-03"})
	expense(expenseCase, store.ExpenseInput{SpentOn: "2026-06-10", Payee: "燈具行", Amount: 8000, Paid: true, PaidOn: "2026-06-10", Reimbursable: true})
	expense(expenseCase, store.ExpenseInput{SpentOn: "2026-06-11", Payee: "還沒付", Amount: 9000})
	expense(expenseCase, store.ExpenseInput{SpentOn: "2025-11-01", Payee: "去年", Amount: 1000, Paid: true, PaidOn: "2025-11-02"})

	quiet := tc.newCase("去年的案子")
	expense(quiet, store.ExpenseInput{SpentOn: "2025-10-01", Payee: "去年", Amount: 2000, Paid: true, PaidOn: "2025-10-01"})
	return annualFixture{contractCase: contractCase, expenseCase: expenseCase}
}

func TestAnnualSummaryTotalsMonthsAndCases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 20, 2, 0, 0, 0, time.UTC)
	tc.anonymous().do(http.MethodGet, "/api/reports/annual?year=2026", nil, http.StatusUnauthorized, nil)
	tc.anonymous().do(http.MethodGet, "/api/reports/annual.csv?year=2026", nil, http.StatusUnauthorized, nil)
	tc.login()
	for _, bad := range []string{"", "2027", "1999", "26", "abcd", "02026"} {
		tc.do(http.MethodGet, "/api/reports/annual?year="+bad, nil, http.StatusBadRequest, nil)
		tc.do(http.MethodGet, "/api/reports/annual.csv?year="+bad, nil, http.StatusBadRequest, nil)
	}
	fixture := tc.annualFixture()

	var summary store.AnnualSummary
	tc.do(http.MethodGet, "/api/reports/annual?year=2026", nil, http.StatusOK, &summary)
	if summary.Year != "2026" || summary.From != "2026-01-01" || summary.To != "2026-12-31" || summary.AsOf != "2026-12-20" {
		t.Fatalf("summary head = %+v", summary)
	}
	if len(summary.Months) != 12 {
		t.Fatalf("months = %+v, want 12", summary.Months)
	}
	want := map[string]store.AnnualMonth{
		"2026-01": {Month: "2026-01", Received: 20000, Net: 20000},
		"2026-02": {Month: "2026-02", Spent: 7000, Net: -7000},
		"2026-03": {Month: "2026-03", Received: 30000, Spent: 5000, Net: 25000},
		"2026-06": {Month: "2026-06", Spent: 8000, Net: -8000, AdvanceOut: 8000},
		"2026-12": {Month: "2026-12", Received: 40000, Net: 40000},
	}
	for _, month := range summary.Months {
		expected, ok := want[month.Month]
		if !ok {
			expected = store.AnnualMonth{Month: month.Month}
		}
		expected.AfterStudioCosts = expected.Net
		if month != expected {
			t.Errorf("month %s = %+v, want %+v", month.Month, month, expected)
		}
	}
	if summary.Received != 90000 || summary.Spent != 20000 || summary.Net != 70000 || summary.AdvanceIn != 0 || summary.AdvanceOut != 8000 {
		t.Fatalf("totals = %+v", summary)
	}
	wantMethods := []store.MethodTotal{{Method: store.PaymentMethodTransfer, Amount: 50000, Count: 2}, {Method: store.PaymentMethodCash, Amount: 40000, Count: 1}}
	if !reflect.DeepEqual(summary.ReceivedByMethod, wantMethods) {
		t.Fatalf("methods = %+v", summary.ReceivedByMethod)
	}
	wantCases := []store.AnnualCase{
		{CaseID: fixture.contractCase, CaseName: "追加減測試", ContractTotal: 112000, Received: 90000, Spent: 5000, Net: 85000},
		{CaseID: fixture.expenseCase, CaseName: "=林宅", Received: 0, Spent: 15000, Net: -15000},
	}
	if !reflect.DeepEqual(summary.Cases, wantCases) {
		t.Fatalf("cases = %+v, want %+v", summary.Cases, wantCases)
	}

	var past store.AnnualSummary
	tc.do(http.MethodGet, "/api/reports/annual?year=2025", nil, http.StatusOK, &past)
	if past.AsOf != "2025-12-31" || len(past.Months) != 12 || past.Received != 10000 || past.Spent != 3000 || len(past.Cases) != 3 {
		t.Fatalf("2025 = %+v", past)
	}

	rows := tc.downloadCSV("/api/reports/annual.csv?year=2026", `filename="annual-2026.csv"`)
	wantRows := [][]string{
		{"月份", "收款", "已付支出", "現金毛利", "其中代墊款收回", "其中幫業主代墊", "工作室開銷", "扣掉工作室開銷後"},
		{"2026-01", "20000", "0", "20000", "0", "0", "0", "20000"},
		{"2026-02", "0", "7000", "-7000", "0", "0", "0", "-7000"},
		{"2026-03", "30000", "5000", "25000", "0", "0", "0", "25000"},
	}
	if !reflect.DeepEqual(rows[:4], wantRows) {
		t.Fatalf("csv head = %q", rows[:4])
	}
	tail := [][]string{
		{"2026 合計", "90000", "20000", "70000", "0", "8000", "0", "70000"},
		{"", "", "", "", "", "", "", ""},
		{"收款方式", "筆數", "金額", "", "", "", "", ""},
		{"匯款", "2", "50000", "", "", "", "", ""},
		{"現金", "1", "40000", "", "", "", "", ""},
		{"合計", "3", "90000", "", "", "", "", ""},
		{"", "", "", "", "", "", "", ""},
		{"案件", "合約金額（含稅）", "本年收款", "本年已付支出", "本年現金毛利", "支出記錄", "", ""},
		{"追加減測試", "112000", "90000", "5000", "85000", "", "", ""},
		{"'=林宅", "0", "0", "15000", "-15000", "", "", ""},
		{"合計", "112000", "90000", "20000", "70000", "", "", ""},
	}
	if got := rows[13:]; !reflect.DeepEqual(got, tail) {
		t.Fatalf("csv tail = %q", got)
	}
}

func TestAnnualSummaryEqualsSumOfMonthlyReports(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 20, 2, 0, 0, 0, time.UTC)
	tc.login()
	tc.annualFixture()
	tc.addStudioCost(monthlyRent(35000, 31, "2025-11"))

	var summary store.AnnualSummary
	tc.do(http.MethodGet, "/api/reports/annual?year=2026", nil, http.StatusOK, &summary)
	if summary.StudioCosts != 11*35000 || summary.AfterStudioCosts != summary.Net-summary.StudioCosts {
		t.Errorf("studio costs of the year = %d, after them %d", summary.StudioCosts, summary.AfterStudioCosts)
	}
	var received, spent, net, advanceIn, advanceOut int64
	methods := map[store.PaymentMethod]store.MethodTotal{}
	for _, month := range summary.Months {
		var report store.MonthlyReport
		tc.do(http.MethodGet, "/api/reports/monthly?month="+month.Month, nil, http.StatusOK, &report)
		got := store.AnnualMonth{Month: report.Month, Received: report.Received, Spent: report.Spent, Net: report.Net, AdvanceIn: report.AdvanceIn, AdvanceOut: report.AdvanceOut, StudioCosts: report.StudioCostTotal, AfterStudioCosts: report.AfterStudioCosts}
		if got != month {
			t.Errorf("month %s: annual %+v, monthly report %+v", month.Month, month, got)
		}
		received += report.Received
		spent += report.Spent
		net += report.Net
		advanceIn += report.AdvanceIn
		advanceOut += report.AdvanceOut
		for _, total := range report.ReceivedByMethod {
			sum := methods[total.Method]
			sum.Method = total.Method
			sum.Amount += total.Amount
			sum.Count += total.Count
			methods[total.Method] = sum
		}
	}
	if summary.Received != received || summary.Spent != spent || summary.Net != net || summary.AdvanceIn != advanceIn || summary.AdvanceOut != advanceOut {
		t.Fatalf("annual totals %+v differ from monthly sums %d/%d/%d/%d/%d", summary, received, spent, net, advanceIn, advanceOut)
	}
	if len(methods) != len(summary.ReceivedByMethod) {
		t.Fatalf("methods = %+v, monthly sums %+v", summary.ReceivedByMethod, methods)
	}
	for _, total := range summary.ReceivedByMethod {
		if methods[total.Method] != total {
			t.Errorf("method %q: annual %+v, monthly sum %+v", total.Method, total, methods[total.Method])
		}
	}
}

func TestAnnualSummaryQueryCountStaysWithinBudget(t *testing.T) {
	t.Parallel()
	const budget = 7
	tc, counter := newQueryCountingTestClient(t)
	*tc.clock = time.Date(2026, 12, 20, 2, 0, 0, 0, time.UTC)
	tc.login()
	annualQueries := func() int64 {
		before := counter.count.Load()
		tc.do(http.MethodGet, "/api/reports/annual?year=2026", nil, http.StatusOK, nil)
		return counter.count.Load() - before
	}
	empty := annualQueries()
	tc.annualFixture()
	tc.annualFixture()
	busy := annualQueries()
	if busy > budget || busy-empty > 1 {
		t.Fatalf("GET /api/reports/annual ran %d queries with no data and %d across 12 months, budget %d", empty, busy, budget)
	}
}
