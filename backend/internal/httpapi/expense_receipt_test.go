package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestExpenseReceiptPhotosStayPrivate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(300000)
	listPath := fmt.Sprintf("/api/cases/%d/expenses", caseID)
	receipt := tc.uploadPhoto(caseID)

	var otherCase store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅"}, http.StatusCreated, &otherCase)
	foreign := tc.uploadPhoto(otherCase.ID)
	tc.do(http.MethodPost, listPath, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "冠軍建材", Amount: 38000, PhotoIDs: []int64{foreign.ID}}, http.StatusBadRequest, nil)

	var expense store.Expense
	tc.do(http.MethodPost, listPath, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "冠軍建材", Amount: 38000, PhotoIDs: []int64{receipt.ID}}, http.StatusCreated, &expense)
	if len(expense.PhotoIDs) != 1 || expense.PhotoIDs[0] != receipt.ID {
		t.Fatalf("created photos = %v", expense.PhotoIDs)
	}
	var listed []store.Expense
	tc.do(http.MethodGet, listPath, nil, http.StatusOK, &listed)
	if len(listed) != 1 || len(listed[0].PhotoIDs) != 1 {
		t.Fatalf("listed = %+v", listed)
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/photos/%d", receipt.ID), nil, http.StatusOK, nil)

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	client := tc.anonymous()
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, receipt.ID), nil, http.StatusNotFound, nil)

	tc.do(http.MethodPut, fmt.Sprintf("/api/expenses/%d", expense.ID), store.ExpenseInput{SpentOn: "2026-12-01", Payee: "冠軍建材", Amount: 38000}, http.StatusOK, &expense)
	if len(expense.PhotoIDs) != 0 {
		t.Fatalf("photos after removal = %v", expense.PhotoIDs)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/expenses/%d", expense.ID), store.ExpenseInput{SpentOn: "2026-12-01", Payee: "冠軍建材", Amount: 38000, PhotoIDs: []int64{receipt.ID}}, http.StatusOK, &expense)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", expense.ID), nil, http.StatusNoContent, nil)
	photo, err := tc.store.GetPhoto(t.Context(), receipt.ID)
	if err != nil || photo.ExpenseID != nil {
		t.Fatalf("photo after delete = %+v, %v", photo, err)
	}
}
