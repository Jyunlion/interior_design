package httpapi

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestDesignerTracksCaseExpenses(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(300000)
	listPath := fmt.Sprintf("/api/cases/%d/expenses", caseID)

	tc.do(http.MethodPost, listPath, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Amount: 0}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, listPath, store.ExpenseInput{SpentOn: "12/1", Payee: "阿明", Amount: 1000}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, listPath, store.ExpenseInput{SpentOn: "2026-12-01", Payee: " ", Amount: 1000}, http.StatusBadRequest, nil)

	var crew store.Expense
	tc.do(http.MethodPost, listPath, store.ExpenseInput{SpentOn: "2026-12-01", Payee: " 阿明 ", Trade: "水電", Amount: 45000, Note: "配管工資"}, http.StatusCreated, &crew)
	if crew.Payee != "阿明" || crew.Amount != 45000 || crew.Paid {
		t.Fatalf("created = %+v", crew)
	}
	var tiles store.Expense
	tc.do(http.MethodPost, listPath, store.ExpenseInput{SpentOn: "2026-12-05", Payee: "冠軍建材", Trade: "泥作", Amount: 38000}, http.StatusCreated, &tiles)
	tc.do(http.MethodPut, fmt.Sprintf("/api/expenses/%d", crew.ID), store.ExpenseInput{SpentOn: "2026-12-02", Payee: "阿明", Trade: "水電", Amount: 48000, Paid: true}, http.StatusOK, &crew)
	if crew.Amount != 48000 || crew.SpentOn != "2026-12-02" || !crew.Paid {
		t.Fatalf("updated = %+v", crew)
	}

	var expenses []store.Expense
	tc.do(http.MethodGet, listPath, nil, http.StatusOK, &expenses)
	if len(expenses) != 2 || expenses[0].ID != tiles.ID {
		t.Fatalf("expenses = %+v", expenses)
	}
	var c store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &c)
	if c.Summary.ExpenseTotal != 86000 {
		t.Fatalf("expense total = %d", c.Summary.ExpenseTotal)
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	response, err := http.Get(tc.server.URL + "/api/share/" + link.Token)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(response.Body)
	_ = response.Body.Close()
	if strings.Contains(string(body), "expense") || strings.Contains(string(body), "86000") {
		t.Fatalf("progress link leaks expenses: %s", body)
	}

	client := tc.anonymous()
	client.do(http.MethodGet, listPath, nil, http.StatusUnauthorized, nil)
	client.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", crew.ID), nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", crew.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", crew.ID), nil, http.StatusNotFound, nil)

	var export caseExport
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.Expenses) != 1 || export.Expenses[0].ID != tiles.ID {
		t.Fatalf("export expenses = %+v", export.Expenses)
	}
}
