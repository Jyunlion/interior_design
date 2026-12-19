package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) payeeAnnualFixture() (int64, int64) {
	tc.t.Helper()
	expense := func(caseID int64, input store.ExpenseInput) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", caseID), input, http.StatusCreated, nil)
	}
	var chen store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "陳大明", Trades: []string{"木作"}, Aliases: []string{"陳師傅"}}, http.StatusCreated, &chen)
	wang := tc.newCase("王宅")
	lin := tc.newCase("=林宅")
	expense(wang, store.ExpenseInput{SpentOn: "2026-03-01", Payee: "陳師傅", Amount: 20010, Note: "木作一期", Paid: true, PaidOn: "2026-03-05"})
	expense(lin, store.ExpenseInput{SpentOn: "2026-05-01", Payee: "陳大明", Trade: "木作", Amount: 20009, Paid: true, PaidOn: "2026-05-02"})
	expense(lin, store.ExpenseInput{SpentOn: "2026-05-03", Payee: "陳大明", Amount: 30000, Paid: true, PaidOn: "2026-05-04"})
	expense(wang, store.ExpenseInput{SpentOn: "2026-06-10", Payee: "冠軍建材", Trade: "泥作", Amount: 8000, Paid: true, PaidOn: "2026-06-10", Reimbursable: true})
	expense(wang, store.ExpenseInput{SpentOn: "2026-06-11", Payee: "冠軍建材", Amount: 50000})
	expense(wang, store.ExpenseInput{SpentOn: "2025-12-31", Payee: "=燈具行", Amount: 4000, Paid: true, PaidOn: "2026-01-01"})
	expense(wang, store.ExpenseInput{SpentOn: "2025-12-30", Payee: "冠軍建材", Amount: 1000, Paid: true, PaidOn: "2025-12-31"})
	return chen.ID, wang
}

func TestPayeeAnnualGroupsPaidExpensesByCrewAndPayee(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 20, 2, 0, 0, 0, time.UTC)
	tc.anonymous().do(http.MethodGet, "/api/reports/payees?year=2026", nil, http.StatusUnauthorized, nil)
	tc.anonymous().do(http.MethodGet, "/api/reports/payees.csv?year=2026", nil, http.StatusUnauthorized, nil)
	tc.login()
	for _, bad := range []string{"", "2027", "1999", "abcd"} {
		tc.do(http.MethodGet, "/api/reports/payees?year="+bad, nil, http.StatusBadRequest, nil)
		tc.do(http.MethodGet, "/api/reports/payees.csv?year="+bad, nil, http.StatusBadRequest, nil)
	}
	chenID, wang := tc.payeeAnnualFixture()

	var payees store.PayeeAnnual
	tc.do(http.MethodGet, "/api/reports/payees?year=2026", nil, http.StatusOK, &payees)
	if payees.Year != "2026" || payees.AsOf != "2026-12-20" || payees.LargeThreshold != 20010 {
		t.Fatalf("head = %+v", payees)
	}
	if payees.Paid != 82019 || payees.Count != 5 || payees.LargeCount != 2 || payees.Advance != 8000 {
		t.Fatalf("totals = %+v", payees)
	}
	if len(payees.Payees) != 3 {
		t.Fatalf("payees = %+v", payees.Payees)
	}
	chen := payees.Payees[0]
	if chen.Key != fmt.Sprintf("crew:%d", chenID) || chen.CrewID != chenID || chen.Name != "陳大明" || chen.Paid != 70019 || chen.Count != 3 || chen.LargeCount != 2 || chen.Advance != 0 {
		t.Fatalf("crew row = %+v", chen)
	}
	if !reflect.DeepEqual(chen.Aliases, []string{"陳師傅"}) || !reflect.DeepEqual(chen.Trades, []string{"木作"}) {
		t.Fatalf("crew aliases/trades = %v / %v", chen.Aliases, chen.Trades)
	}
	first := chen.Expenses[0]
	if first.CaseID != wang || first.CaseName != "王宅" || first.PaidOn != "2026-03-05" || first.Note != "木作一期" || first.Amount != 20010 || first.Payee != "陳師傅" {
		t.Fatalf("first expense = %+v", first)
	}
	supplier := payees.Payees[1]
	if supplier.Key != "payee:冠軍建材" || supplier.CrewID != 0 || supplier.Paid != 8000 || supplier.Count != 1 || supplier.Advance != 8000 || !reflect.DeepEqual(supplier.Trades, []string{"泥作"}) || len(supplier.Aliases) != 0 {
		t.Fatalf("supplier row = %+v", supplier)
	}
	if lamp := payees.Payees[2]; lamp.Name != "=燈具行" || lamp.Paid != 4000 {
		t.Fatalf("lamp row = %+v", lamp)
	}

	rows := tc.downloadCSV("/api/reports/payees.csv?year=2026", `filename="payees-2026.csv"`)
	want := [][]string{
		{"付款對象", "其他寫法", "工種", "已付總額", "筆數", "單筆超過 2 萬筆數", "其中代墊", ""},
		{"陳大明", "陳師傅", "木作", "70019", "3", "2", "0", ""},
		{"冠軍建材", "", "泥作", "8000", "1", "0", "8000", ""},
		{"'=燈具行", "", "", "4000", "1", "0", "0", ""},
		{"2026 合計", "", "", "82019", "5", "2", "8000", ""},
		{"", "", "", "", "", "", "", ""},
		{"付款對象", "付款日", "案件", "支出記錄的付款對象", "工種", "備註", "金額", "代墊"},
		{"陳大明", "2026-03-05", "王宅", "陳師傅", "", "木作一期", "20010", ""},
		{"陳大明", "2026-05-02", "'=林宅", "陳大明", "木作", "", "20009", ""},
		{"陳大明", "2026-05-04", "'=林宅", "陳大明", "", "", "30000", ""},
		{"冠軍建材", "2026-06-10", "王宅", "冠軍建材", "泥作", "", "8000", "是"},
		{"'=燈具行", "2026-01-01", "王宅", "'=燈具行", "", "", "4000", ""},
	}
	if !reflect.DeepEqual(rows, want) {
		t.Fatalf("csv = %q", rows)
	}
}

func TestPayeeAnnualTotalEqualsAnnualSummarySpent(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 20, 2, 0, 0, 0, time.UTC)
	tc.login()
	tc.annualFixture()
	tc.payeeAnnualFixture()
	for _, year := range []string{"2025", "2026"} {
		var summary store.AnnualSummary
		tc.do(http.MethodGet, "/api/reports/annual?year="+year, nil, http.StatusOK, &summary)
		var payees store.PayeeAnnual
		tc.do(http.MethodGet, "/api/reports/payees?year="+year, nil, http.StatusOK, &payees)
		if payees.Paid != summary.Spent || payees.Advance != summary.AdvanceOut {
			t.Fatalf("%s: payees paid %d advance %d, annual spent %d advance %d", year, payees.Paid, payees.Advance, summary.Spent, summary.AdvanceOut)
		}
	}
}

func TestPayeeAnnualWithNoPaidExpenses(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 20, 2, 0, 0, 0, time.UTC)
	tc.login()
	var empty store.PayeeAnnual
	tc.do(http.MethodGet, "/api/reports/payees?year=2026", nil, http.StatusOK, &empty)
	if empty.Payees == nil || len(empty.Payees) != 0 || empty.Paid != 0 {
		t.Fatalf("empty = %+v", empty)
	}
	rows := tc.downloadCSV("/api/reports/payees.csv?year=2026", `filename="payees-2026.csv"`)
	if len(rows) != 4 || rows[1][0] != "2026 合計" {
		t.Fatalf("empty csv = %q", rows)
	}
}

func TestPayeeAnnualQueryCountStaysWithinBudget(t *testing.T) {
	t.Parallel()
	const budget = 5
	tc, counter := newQueryCountingTestClient(t)
	*tc.clock = time.Date(2026, 12, 20, 2, 0, 0, 0, time.UTC)
	tc.login()
	payeeQueries := func() int64 {
		before := counter.count.Load()
		tc.do(http.MethodGet, "/api/reports/payees?year=2026", nil, http.StatusOK, nil)
		return counter.count.Load() - before
	}
	empty := payeeQueries()
	tc.annualFixture()
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Aliases: []string{"陳師傅"}}, http.StatusCreated, nil)
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿華"}, http.StatusCreated, nil)
	busy := payeeQueries()
	if busy > budget || busy != empty {
		t.Fatalf("GET /api/reports/payees ran %d queries with no data and %d with data, budget %d", empty, busy, budget)
	}
}
