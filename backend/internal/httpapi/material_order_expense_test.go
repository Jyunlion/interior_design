package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestMaterialOrderBecomesLinkedExpense(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 19, 2, 0, 0, 0, time.UTC)
	caseID := tc.newCase("王宅")
	tile := tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", CrewName: "阿土", StartsOn: "2026-12-23", EndsOn: "2026-12-26"})
	var order store.MaterialOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/material-orders", caseID), store.MaterialOrderInput{Item: "霧面灰地磚", Vendor: "大同建材", Note: "40 箱", Trade: "泥作"}, http.StatusCreated, &order)
	path := fmt.Sprintf("/api/material-orders/%d/expense", order.ID)
	expense := store.ExpenseInput{SpentOn: "2026-12-19", Payee: "大同建材", Trade: "泥作", Amount: 18500, Note: "霧面灰地磚（40 箱）", Paid: true, PaidOn: "2026-12-19"}
	tc.do(http.MethodPost, path, expense, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/arrived", order.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, path, map[string]any{"amount": 1, "unknown": true}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, store.ExpenseInput{SpentOn: "2026-12-19", Payee: "大同建材"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/material-orders/999999/expense", expense, http.StatusNotFound, nil)

	var linked store.MaterialOrder
	tc.do(http.MethodPost, path, expense, http.StatusCreated, &linked)
	if linked.ExpenseID == nil || linked.ExpenseAmount != 18500 {
		t.Fatalf("linked = %+v", linked)
	}
	tc.do(http.MethodPost, path, expense, http.StatusConflict, nil)
	var expenses []store.Expense
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/expenses", caseID), nil, http.StatusOK, &expenses)
	if len(expenses) != 1 || expenses[0].ID != *linked.ExpenseID || expenses[0].Payee != "大同建材" || expenses[0].Note != "霧面灰地磚（40 箱）" {
		t.Fatalf("expenses = %+v", expenses)
	}
	if summary := tc.listedCases()[caseID]; summary.ExpenseTotal != 18500 {
		t.Fatalf("summary = %+v", summary)
	}

	var records store.CaseRecords
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &records)
	if len(records.MaterialOrders) != 1 || records.MaterialOrders[0].ExpenseID == nil || *records.MaterialOrders[0].ExpenseID != *linked.ExpenseID {
		t.Fatalf("export material orders = %+v", records.MaterialOrders)
	}
	if status, body := tc.anonymous().shareGet("/api/share/" + tc.assignmentLink(tile)); status != http.StatusOK || strings.Contains(body, "18500") || strings.Contains(body, "expense") {
		t.Fatalf("crew link leaks the expense: %d %s", status, body)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", *linked.ExpenseID), nil, http.StatusNoContent, nil)
	var listed caseMaterialOrders
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/material-orders", caseID), nil, http.StatusOK, &listed)
	if len(listed.Orders) != 1 || listed.Orders[0].ExpenseID != nil || listed.Orders[0].ExpenseAmount != 0 {
		t.Fatalf("orders after expense delete = %+v", listed.Orders)
	}
	tc.do(http.MethodPost, path, expense, http.StatusCreated, nil)
}
