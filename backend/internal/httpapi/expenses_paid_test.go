package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestMarkSeveralExpensesPaid(t *testing.T) {
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodPost, "/api/expenses/paid", markExpensesPaidRequest{IDs: []int64{1}}, http.StatusUnauthorized, nil)
	tc.login()
	tc.do(http.MethodPost, "/api/expenses/paid", markExpensesPaidRequest{}, http.StatusBadRequest, nil)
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
	tc.do(http.MethodPost, "/api/expenses/paid", markExpensesPaidRequest{IDs: []int64{first.ID, second.ID, 999999}}, http.StatusOK, &result)
	if result.Updated != 2 {
		t.Fatalf("updated = %d", result.Updated)
	}
	tc.do(http.MethodPost, "/api/expenses/paid", markExpensesPaidRequest{IDs: []int64{first.ID}}, http.StatusOK, &result)
	if result.Updated != 0 {
		t.Fatalf("already paid should not count: %d", result.Updated)
	}
	var overview store.ReceivablesOverview
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
	if len(overview.Payables) != 1 || overview.Payables[0].ExpenseID != other.ID {
		t.Fatalf("payables = %+v", overview.Payables)
	}
}
