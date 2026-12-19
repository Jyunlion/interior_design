package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestMarkSeveralExpensesPaid(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodPost, "/api/expenses/paid", store.MarkExpensesPaidInput{IDs: []int64{1}}, http.StatusUnauthorized, nil)
	tc.login()
	tc.do(http.MethodPost, "/api/expenses/paid", store.MarkExpensesPaidInput{}, http.StatusBadRequest, nil)
	var home, office store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅"}, http.StatusCreated, &home)
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅"}, http.StatusCreated, &office)
	add := func(caseID int64, amount int64) store.Expense {
		var expense store.Expense
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", caseID), store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Amount: amount}, http.StatusCreated, &expense)
		return expense
	}
	first, second, other := add(home.ID, 30000), add(office.ID, 20000), add(home.ID, 5000)

	var result markExpensesPaidResponse
	tc.do(http.MethodPost, "/api/expenses/paid", store.MarkExpensesPaidInput{IDs: []int64{first.ID, second.ID, 999999}}, http.StatusOK, &result)
	if result.Updated != 2 {
		t.Fatalf("updated = %d", result.Updated)
	}
	tc.do(http.MethodPost, "/api/expenses/paid", store.MarkExpensesPaidInput{IDs: []int64{first.ID}}, http.StatusOK, &result)
	if result.Updated != 0 {
		t.Fatalf("already paid should not count: %d", result.Updated)
	}
	var overview store.ReceivablesOverview
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
	if len(overview.Payables) != 1 || overview.Payables[0].ExpenseID != other.ID {
		t.Fatalf("payables = %+v", overview.Payables)
	}
}

func TestMarkExpensesPaidOnChosenDate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 11, 2, 0, 0, 0, time.UTC)
	home := tc.newCase("王宅")
	add := func(note string) store.Expense {
		var expense store.Expense
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", home), store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 1000, Note: note}, http.StatusCreated, &expense)
		return expense
	}
	first, second, third := add("廚房插座移位"), add(""), add("")

	var overview store.ReceivablesOverview
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
	if len(overview.Payables) != 3 || overview.Payables[0].Note != "廚房插座移位" {
		t.Fatalf("payables should carry the expense note: %+v", overview.Payables)
	}

	tc.do(http.MethodPost, "/api/expenses/paid", store.MarkExpensesPaidInput{IDs: []int64{first.ID}, PaidOn: "2026-12-12"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/expenses/paid", store.MarkExpensesPaidInput{IDs: []int64{first.ID}, PaidOn: "12/10"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/expenses/paid", store.MarkExpensesPaidInput{IDs: []int64{first.ID, second.ID}, PaidOn: "2026-12-10"}, http.StatusOK, nil)
	tc.do(http.MethodPost, "/api/expenses/paid", map[string]any{"ids": []int64{third.ID}, "paidOn": ""}, http.StatusOK, nil)

	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
	paidOn := map[int64]string{}
	for _, paid := range overview.RecentlyPaid {
		paidOn[paid.ExpenseID] = paid.PaidOn
	}
	if paidOn[first.ID] != "2026-12-10" || paidOn[second.ID] != "2026-12-10" || paidOn[third.ID] != "2026-12-11" {
		t.Fatalf("paid dates = %v", paidOn)
	}
	if overview.RecentlyPaid[1].Note != "廚房插座移位" {
		t.Fatalf("recently paid should carry the note: %+v", overview.RecentlyPaid)
	}
}
