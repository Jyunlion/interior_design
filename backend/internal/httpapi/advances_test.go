package httpapi

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) addExpense(caseID int64, input store.ExpenseInput) store.Expense {
	tc.t.Helper()
	var expense store.Expense
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", caseID), input, http.StatusCreated, &expense)
	return expense
}

func (tc *testClient) payments(caseID int64) paymentsResponse {
	tc.t.Helper()
	var payments paymentsResponse
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", caseID), nil, http.StatusOK, &payments)
	return payments
}

func TestAdvancesAreBilledSeparatelyAndExcludedFromCosts(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.discountedCase()
	tc.setMilestones(caseID, 300000, 200000)
	photo := tc.uploadPhoto(caseID)
	fridge := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-20", Payee: "全國電子", Trade: "家電", Amount: 32000, Note: "冰箱", Paid: true, PaidOn: "2026-11-20", Reimbursable: true, PhotoIDs: []int64{photo.ID}})
	tiles := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "冠軍建材", Amount: 18000, Note: "業主自選磁磚", Paid: true, Reimbursable: true})
	labour := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 80000, Paid: true})
	if !fridge.Reimbursable || fridge.AdvanceID != nil || labour.Reimbursable {
		t.Fatalf("expenses: %+v %+v", fridge, labour)
	}

	var summary store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &summary)
	if summary.Summary.ExpenseTotal != 80000 {
		t.Fatalf("advances must not count as costs: %d", summary.Summary.ExpenseTotal)
	}
	payments := tc.payments(caseID)
	if len(payments.UnbilledAdvances) != 2 || payments.UnbilledAdvances[0].ID != fridge.ID || len(payments.Advances) != 0 {
		t.Fatalf("unbilled: %+v", payments.UnbilledAdvances)
	}

	var other store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "別的案子"}, http.StatusCreated, &other)
	otherAdvance := tc.addExpense(other.ID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "全國電子", Amount: 5000, Paid: true, Reimbursable: true})
	path := fmt.Sprintf("/api/cases/%d/advances", caseID)
	tc.do(http.MethodPost, path, store.AdvanceBillInput{ExpenseIDs: []int64{fridge.ID, labour.ID}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, store.AdvanceBillInput{ExpenseIDs: []int64{otherAdvance.ID}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, store.AdvanceBillInput{}, http.StatusBadRequest, nil)
	tc.anonymous().do(http.MethodPost, path, store.AdvanceBillInput{ExpenseIDs: []int64{fridge.ID}}, http.StatusUnauthorized, nil)

	var advance store.PaymentMilestone
	tc.do(http.MethodPost, path, store.AdvanceBillInput{ExpenseIDs: []int64{fridge.ID, tiles.ID, fridge.ID}}, http.StatusCreated, &advance)
	if advance.Kind != store.MilestoneAdvance || advance.Name != "代墊款" || advance.Amount != 50000 || len(advance.AdvanceItems) != 2 || advance.AdvanceItems[0].Note != "冰箱" {
		t.Fatalf("advance request: %+v", advance)
	}
	tc.do(http.MethodPost, path, store.AdvanceBillInput{ExpenseIDs: []int64{fridge.ID}}, http.StatusBadRequest, nil)
	payments = tc.payments(caseID)
	if len(payments.UnbilledAdvances) != 0 || len(payments.Advances) != 1 || len(payments.Milestones) != 2 || amountsOf(payments.Milestones)[0] != 300000 {
		t.Fatalf("payments after billing: %+v", payments)
	}

	billed := fridge.ExpenseInput
	billed.Amount = 31000
	tc.do(http.MethodPut, fmt.Sprintf("/api/expenses/%d", fridge.ID), billed, http.StatusConflict, nil)
	billed.Amount, billed.Reimbursable = 32000, false
	tc.do(http.MethodPut, fmt.Sprintf("/api/expenses/%d", fridge.ID), billed, http.StatusConflict, nil)
	billed.Reimbursable, billed.Note = true, "冰箱 600L"
	tc.do(http.MethodPut, fmt.Sprintf("/api/expenses/%d", fridge.ID), billed, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", fridge.ID), nil, http.StatusConflict, nil)

	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", advance.ID), nil, http.StatusOK, &advance)
	response, err := http.Get(tc.server.URL + "/api/share/" + advance.ShareToken)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(response.Body)
	_ = response.Body.Close()
	for _, want := range []string{"advanceItems", "冰箱 600L", "業主自選磁磚"} {
		if !strings.Contains(string(raw), want) {
			t.Fatalf("advance share view misses %q: %s", want, raw)
		}
	}
	for _, leak := range []string{"photoIds", "阿明", "unitCost"} {
		if strings.Contains(string(raw), leak) {
			t.Fatalf("advance share view leaks %q: %s", leak, raw)
		}
	}
	var todos []designerClientTodo
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
	if len(todos) != 1 || todos[0].Kind != todoAdvance || todos[0].Amount != 50000 {
		t.Fatalf("client todos: %+v", todos)
	}
	var overview store.ReceivablesOverview
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
	if len(overview.Receivables) != 1 || overview.Receivables[0].Kind != store.MilestoneAdvance || len(overview.UnbilledAdvances) != 1 || overview.UnbilledAdvances[0].CaseID != other.ID {
		t.Fatalf("receivables: %+v / %+v", overview.Receivables, overview.UnbilledAdvances)
	}
	for _, margin := range overview.Margins {
		if margin.CaseID == caseID && margin.ExpenseTotal != 80000 {
			t.Fatalf("margin counts advances: %+v", margin)
		}
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", advance.ID), store.PaymentInput{PaidAmount: 50000, PaidOn: "2026-12-01"}, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/payments/%d", advance.ID), nil, http.StatusConflict, nil)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "燈飾店", Amount: 6000, Paid: true, Reimbursable: true})

	var record store.SettlementRecord
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &record)
	s := record.Settlement
	if len(s.Advances) != 3 || s.AdvanceTotal != 56000 || s.AdvancePaidTotal != 50000 || s.AdvanceBalance != 6000 || len(s.AdvancePayments) != 1 {
		t.Fatalf("settlement advances: %+v", s)
	}
	if s.ContractTotal != 500000 || s.PaidTotal != 0 || s.Balance != 500000 {
		t.Fatalf("advances leaked into construction totals: %+v", s)
	}

	report := tc.monthlyReport("2026-12")
	if report.AdvanceIn != 50000 || report.AdvanceOut != 29000 || report.Received != 50000 {
		t.Fatalf("monthly advances: in %d out %d received %d", report.AdvanceIn, report.AdvanceOut, report.Received)
	}
	ledger, err := tc.client.Get(tc.server.URL + "/api/ledger.csv?month=2026-12")
	if err != nil {
		t.Fatal(err)
	}
	csv, _ := io.ReadAll(ledger.Body)
	_ = ledger.Body.Close()
	if !strings.Contains(string(csv), "代墊款收回") || !strings.Contains(string(csv), "代墊支出") {
		t.Fatalf("ledger: %s", csv)
	}

	var second store.PaymentMilestone
	lamp := tc.payments(caseID).UnbilledAdvances
	tc.do(http.MethodPost, path, store.AdvanceBillInput{Name: "代墊款（燈具）", ExpenseIDs: []int64{lamp[0].ID}}, http.StatusCreated, &second)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", second.ID), nil, http.StatusOK, &second)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/payments/%d", second.ID), nil, http.StatusNoContent, nil)
	tc.anonymous().do(http.MethodGet, "/api/share/"+second.ShareToken, nil, http.StatusNotFound, nil)
	if unbilled := tc.payments(caseID).UnbilledAdvances; len(unbilled) != 1 || unbilled[0].AdvanceID != nil {
		t.Fatalf("deleting the request should unbill its advances: %+v", unbilled)
	}
}
