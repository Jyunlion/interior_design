package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestExpensePaidOnFollowsPaidState(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 31, 16, 30, 0, 0, time.UTC)
	tc.login()
	caseID := tc.newCase("王宅")
	path := fmt.Sprintf("/api/cases/%d/expenses", caseID)

	var paid store.Expense
	tc.do(http.MethodPost, path, store.ExpenseInput{SpentOn: "2026-12-30", Payee: "阿明", Amount: 10000, Paid: true}, http.StatusCreated, &paid)
	if paid.PaidOn != "2027-01-01" {
		t.Errorf("quick paid expense paidOn = %q, want today in Taipei 2027-01-01", paid.PaidOn)
	}
	var unpaid store.Expense
	tc.do(http.MethodPost, path, store.ExpenseInput{SpentOn: "2026-12-30", Payee: "冠軍建材", Amount: 20000, PaidOn: "2026-12-30"}, http.StatusCreated, &unpaid)
	if unpaid.Paid || unpaid.PaidOn != "" {
		t.Errorf("unpaid expense = %+v, want no paidOn", unpaid)
	}
	var given store.Expense
	tc.do(http.MethodPost, path, store.ExpenseInput{SpentOn: "2026-12-20", Payee: "陳師傅", Amount: 3000, Paid: true, PaidOn: "2026-12-15"}, http.StatusCreated, &given)
	if given.PaidOn != "2026-12-15" {
		t.Errorf("given paidOn = %q", given.PaidOn)
	}

	var failure errorResponse
	tc.do(http.MethodPost, path, store.ExpenseInput{SpentOn: "2026-12-30", Payee: "阿明", Amount: 1, Paid: true, PaidOn: "2027-01-02"}, http.StatusBadRequest, &failure)
	if failure.Message != "付款日不能晚於今天" {
		t.Errorf("future paidOn error = %q", failure.Message)
	}
	tc.do(http.MethodPost, path, store.ExpenseInput{SpentOn: "2026-12-30", Payee: "阿明", Amount: 1, Paid: true, PaidOn: "12/30"}, http.StatusBadRequest, &failure)
	if failure.Message != "請選擇付款日" {
		t.Errorf("bad paidOn error = %q", failure.Message)
	}

	*tc.clock = time.Date(2027, 1, 3, 2, 0, 0, 0, time.UTC)
	tc.login()
	edited := paid.ExpenseInput
	edited.Note = "改備註"
	edited.PaidOn = ""
	var kept store.Expense
	tc.do(http.MethodPut, fmt.Sprintf("/api/expenses/%d", paid.ID), edited, http.StatusOK, &kept)
	if kept.PaidOn != "2027-01-01" {
		t.Errorf("editing a paid expense without paidOn changed it to %q", kept.PaidOn)
	}
	edited.PaidOn = "2026-12-31"
	var moved store.Expense
	tc.do(http.MethodPut, fmt.Sprintf("/api/expenses/%d", paid.ID), edited, http.StatusOK, &moved)
	if moved.PaidOn != "2026-12-31" {
		t.Errorf("edited paidOn = %q", moved.PaidOn)
	}
	edited.Paid = false
	var cleared store.Expense
	tc.do(http.MethodPut, fmt.Sprintf("/api/expenses/%d", paid.ID), edited, http.StatusOK, &cleared)
	if cleared.Paid || cleared.PaidOn != "" {
		t.Errorf("un-marked expense = %+v, want paidOn cleared", cleared)
	}
	toggled := unpaid.ExpenseInput
	toggled.Paid = true
	var marked store.Expense
	tc.do(http.MethodPut, fmt.Sprintf("/api/expenses/%d", unpaid.ID), toggled, http.StatusOK, &marked)
	if marked.PaidOn != "2027-01-03" {
		t.Errorf("toggled paidOn = %q, want today", marked.PaidOn)
	}

	*tc.clock = time.Date(2027, 1, 31, 16, 0, 0, 0, time.UTC)
	tc.login()
	tc.do(http.MethodPost, "/api/expenses/paid", store.MarkExpensesPaidInput{IDs: []int64{paid.ID}}, http.StatusOK, nil)
	var expenses []store.Expense
	tc.do(http.MethodGet, path, nil, http.StatusOK, &expenses)
	for _, e := range expenses {
		if e.ID == paid.ID && e.PaidOn != "2027-02-01" {
			t.Errorf("bulk mark paidOn = %q, want Taipei 2027-02-01", e.PaidOn)
		}
	}
}

func TestMonthlyReportCountsExpensesByPaidOn(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.newCase("林宅")
	path := fmt.Sprintf("/api/cases/%d/expenses", caseID)
	add := func(input store.ExpenseInput) store.Expense {
		var expense store.Expense
		tc.do(http.MethodPost, path, input, http.StatusCreated, &expense)
		return expense
	}
	add(store.ExpenseInput{SpentOn: "2026-11-20", Payee: "阿明", Trade: "水電", Amount: 50000, Paid: true, PaidOn: "2026-12-01"})
	add(store.ExpenseInput{SpentOn: "2026-11-25", Payee: "冠軍建材", Amount: 7000, Paid: true, PaidOn: "2026-11-30"})
	add(store.ExpenseInput{SpentOn: "2026-11-28", Payee: "陳師傅", Amount: 4000})
	add(store.ExpenseInput{SpentOn: "2026-12-05", Payee: "陳師傅", Amount: 9000})
	add(store.ExpenseInput{SpentOn: "2026-12-08", Payee: "阿明", Trade: "水電", Amount: 2000, Paid: true, PaidOn: "2026-12-08"})

	november := tc.monthlyReport("2026-11")
	if november.Spent != 7000 || november.Unpaid != 54000 {
		t.Errorf("november spent/unpaid = %d/%d, want 7000/54000 (阿明 was paid on 12/1)", november.Spent, november.Unpaid)
	}
	if len(november.UnpaidExpenses) != 2 || november.UnpaidExpenses[0].PaidOn != "2026-12-01" || november.UnpaidExpenses[1].Paid {
		t.Errorf("november unpaid = %+v", november.UnpaidExpenses)
	}
	december := tc.monthlyReport("2026-12")
	if december.Spent != 52000 || december.Unpaid != 9000 || december.Net != -52000 {
		t.Errorf("december spent/unpaid/net = %d/%d/%d, want 52000/9000/-52000", december.Spent, december.Unpaid, december.Net)
	}
	if len(december.Expenses) != 2 || december.Expenses[0].SpentOn != "2026-11-20" || december.Expenses[0].PaidOn != "2026-12-01" {
		t.Errorf("december paid expenses = %+v", december.Expenses)
	}
	if len(december.Payees) != 1 || december.Payees[0].Amount != 52000 || december.Payees[0].Count != 2 {
		t.Errorf("december payees = %+v", december.Payees)
	}

	var overview store.ReceivablesOverview
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
	if overview.SpentThisMonth != 52000 || overview.SpentLastMonth != 7000 {
		t.Errorf("overview spent this/last month = %d/%d, want 52000/7000 by paid date", overview.SpentThisMonth, overview.SpentLastMonth)
	}
}
