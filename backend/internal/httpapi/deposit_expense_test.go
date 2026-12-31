package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestDepositDeductionBecomesOneLinkedExpense(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	deposit := tc.addDeposit(caseID, map[string]any{"payee": "管委會", "amount": 30000, "paidOn": "2026-11-20", "note": "裝修保證金"})
	path := fmt.Sprintf("/api/deposits/%d/expense", deposit.ID)
	expense := store.ExpenseInput{SpentOn: "2026-12-01", Payee: "管委會", Trade: "其他", Amount: 5000, Note: "押金被扣（裝修保證金）", Paid: true, PaidOn: "2026-12-01"}

	tc.anonymous().do(http.MethodPost, path, expense, http.StatusUnauthorized, nil)
	tc.do(http.MethodPost, path, expense, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/deposits/%d/refund", deposit.ID), map[string]any{"refundedOn": "2026-12-01", "refundedAmount": 30000}, http.StatusOK, nil)
	tc.do(http.MethodPost, path, expense, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/deposits/%d/refund", deposit.ID), map[string]any{"refundedOn": "2026-12-01", "refundedAmount": 25000}, http.StatusOK, nil)
	tc.do(http.MethodPost, path, map[string]any{"spentOn": "2026-12-01", "payee": "管委會", "amount": 5000, "depositId": 1}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, store.ExpenseInput{SpentOn: "2026-12-01", Payee: " ", Amount: 5000}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/deposits/999999/expense", expense, http.StatusNotFound, nil)

	var linked store.Deposit
	tc.do(http.MethodPost, path, expense, http.StatusCreated, &linked)
	if linked.ExpenseID == nil {
		t.Fatalf("deposit should link the expense: %+v", linked)
	}
	var expenses []store.Expense
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/expenses", caseID), nil, http.StatusOK, &expenses)
	if len(expenses) != 1 || expenses[0].ID != *linked.ExpenseID || expenses[0].Amount != 5000 || expenses[0].Payee != "管委會" ||
		expenses[0].Trade != "其他" || expenses[0].Note != "押金被扣（裝修保證金）" || expenses[0].PaidOn != "2026-12-01" {
		t.Fatalf("expenses = %+v", expenses)
	}
	if summary := tc.caseSummary(caseID); summary.ExpenseTotal != 5000 {
		t.Fatalf("expense total = %d", summary.ExpenseTotal)
	}
	tc.do(http.MethodPost, path, expense, http.StatusConflict, nil)

	var records store.CaseRecords
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &records)
	if len(records.Deposits) != 1 || records.Deposits[0].ExpenseID == nil || *records.Deposits[0].ExpenseID != *linked.ExpenseID {
		t.Fatalf("export deposits = %+v", records.Deposits)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", *linked.ExpenseID), nil, http.StatusNoContent, nil)
	var deposits []store.Deposit
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/deposits", caseID), nil, http.StatusOK, &deposits)
	if len(deposits) != 1 || deposits[0].ExpenseID != nil {
		t.Fatalf("deleting the expense should unlink it: %+v", deposits)
	}
	tc.do(http.MethodPost, path, expense, http.StatusCreated, &linked)
	if linked.ExpenseID == nil {
		t.Fatalf("relinked = %+v", linked)
	}
}

func TestDepositDeductionStaysInStepWithItsExpense(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	deposit := tc.addDeposit(caseID, map[string]any{"payee": "管委會", "amount": 10000, "paidOn": "2026-11-20"})
	path := fmt.Sprintf("/api/deposits/%d", deposit.ID)
	refund := func(amount int64, wantStatus int) {
		t.Helper()
		tc.do(http.MethodPost, path+"/refund", store.DepositRefundInput{RefundedOn: "2026-12-01", RefundedAmount: amount}, wantStatus, nil)
	}
	refund(8000, http.StatusOK)
	var linked store.Deposit
	tc.do(http.MethodPost, path+"/expense", store.ExpenseInput{SpentOn: "2026-12-01", Payee: "管委會", Amount: 2000, Paid: true, PaidOn: "2026-12-01"}, http.StatusCreated, &linked)

	var refused struct {
		Message string `json:"message"`
	}
	tc.do(http.MethodDelete, path+"/refund", nil, http.StatusConflict, &refused)
	if refused.Message != "被扣的錢已記成支出，請先刪掉那筆支出再改" {
		t.Fatalf("message = %q", refused.Message)
	}
	refund(5000, http.StatusConflict)
	refund(8000, http.StatusOK)
	tc.do(http.MethodPut, path, store.DepositInput{Payee: "管委會", Amount: 12000, PaidOn: "2026-11-20"}, http.StatusConflict, nil)
	tc.do(http.MethodPut, path, store.DepositInput{Payee: "社區管委會", Amount: 10000, PaidOn: "2026-11-20"}, http.StatusOK, nil)

	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", *linked.ExpenseID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, path+"/refund", nil, http.StatusOK, nil)
	refund(5000, http.StatusOK)
	tc.do(http.MethodPost, path+"/expense", store.ExpenseInput{SpentOn: "2026-12-01", Payee: "管委會", Amount: 5000, Paid: true, PaidOn: "2026-12-01"}, http.StatusCreated, nil)
	if report := tc.monthlyReport("2026-12"); report.Spent != 5000 {
		t.Fatalf("spent = %d", report.Spent)
	}
}
