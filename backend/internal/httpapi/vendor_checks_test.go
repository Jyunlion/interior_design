package httpapi

import (
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const tileShop = "大同磁磚"

func (tc *testClient) vendorMonth(month string) store.VendorMonth {
	tc.t.Helper()
	var found store.VendorMonth
	tc.do(http.MethodGet, "/api/vendor-checks?month="+month, nil, http.StatusOK, &found)
	return found
}

func (tc *testClient) vendorStatement(vendor string) store.VendorStatement {
	tc.t.Helper()
	var statement store.VendorStatement
	tc.do(http.MethodGet, "/api/vendor-checks/statement?month=2026-12&vendor="+url.QueryEscape(vendor), nil, http.StatusOK, &statement)
	return statement
}

func (tc *testClient) saveVendorCheck(input store.VendorCheckInput) {
	tc.t.Helper()
	tc.do(http.MethodPut, "/api/vendor-checks", input, http.StatusNoContent, nil)
}

func (tc *testClient) payVendorCheck(input store.VendorCheckPayInput, want int) store.VendorStatement {
	tc.t.Helper()
	var statement store.VendorStatement
	if want != http.StatusOK {
		tc.do(http.MethodPost, "/api/vendor-checks/paid", input, want, nil)
		return statement
	}
	tc.do(http.MethodPost, "/api/vendor-checks/paid", input, want, &statement)
	return statement
}

func (tc *testClient) billed(caseID int64, payee, spentOn string, amount int64) store.Expense {
	tc.t.Helper()
	return tc.addExpense(caseID, store.ExpenseInput{SpentOn: spentOn, Payee: payee, Trade: "泥作", Amount: amount, Note: "拋光磚", ExpectedPayOn: "2027-01-05"})
}

func vendorPayment(expenses ...store.Expense) store.VendorCheckPayInput {
	input := store.VendorCheckPayInput{Vendor: tileShop, Month: "2026-12", PaidOn: "2026-12-01", Method: store.VendorPaidByCheque}
	for _, expense := range expenses {
		input.Expenses = append(input.Expenses, store.PayoutExpense{ID: expense.ID, Amount: expense.Amount})
		input.Total += expense.Amount
	}
	return input
}

func amountOf(value int64) *int64 { return &value }

func TestVendorStatementListsOneShopAcrossCases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/vendor-checks?month=2026-12", nil, http.StatusUnauthorized, nil)
	tc.login()
	lin, wang := tc.newCase("林宅"), tc.newCase("王先生 信義區住宅")
	contact := tc.newContact(store.CrewContactInput{Name: tileShop, Aliases: []string{"大同磁磚行"}})
	tc.do(http.MethodPut, fmt.Sprintf("/api/crew-contacts/%d/bank-account", contact.ID), store.CrewBankAccount{BankCode: "822", AccountNo: "123456789012"}, http.StatusOK, nil)
	earlier := tc.billed(lin, tileShop, "2026-11-20", 3000)
	inMonth := tc.billed(wang, "大同磁磚行", "2026-12-01", 12000)
	tc.billed(lin, tileShop, "2027-01-02", 700)
	paid := tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: tileShop, Amount: 800, Paid: true, PaidOn: "2026-12-01"})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-10-01", Payee: tileShop, Amount: 900, Paid: true, PaidOn: "2026-10-01"})
	tc.billed(lin, "阿明", "2026-12-01", 5000)
	order := tc.materialOrder(lin, store.MaterialOrderInput{Item: "填縫劑", Vendor: tileShop, OrderedOn: "2026-11-28"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/arrived", order.ID), nil, http.StatusOK, nil)

	statement := tc.vendorStatement("大同磁磚行")
	if statement.Vendor != tileShop || len(statement.Names) != 2 || statement.BankAccount == nil || len(statement.Paid) != 0 {
		t.Fatalf("statement = %+v", statement)
	}
	if len(statement.Lines) != 3 || statement.Lines[0].ExpenseID != earlier.ID || statement.Lines[1].ExpenseID != inMonth.ID || statement.Lines[1].Site != "信義區住宅" || statement.Lines[2].PaidOn != "2026-12-01" || statement.Lines[2].ExpenseID != paid.ID {
		t.Fatalf("lines = %+v", statement.Lines)
	}
	if len(statement.Orders) != 1 || statement.Orders[0].ArrivedOn != "2026-12-01" {
		t.Fatalf("orders = %+v", statement.Orders)
	}
	before := tc.vendorMonth("2026-12").Vendors
	if len(before) != 2 || before[0].Name != tileShop || !before[0].Supplier || before[0].Unpaid != 2 || before[0].Owed != 15000 || before[0].Orders != 1 || before[0].Cases != 2 || before[0].Started || before[1].Supplier {
		t.Fatalf("vendors = %+v", before)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/expense", order.ID), store.ExpenseInput{SpentOn: "2026-12-01", Payee: tileShop, Amount: 450, Note: "填縫劑"}, http.StatusCreated, nil)
	after := tc.vendorStatement(tileShop)
	if len(after.Orders) != 0 || len(after.Lines) != 4 || !after.Lines[3].FromOrder {
		t.Fatalf("a recorded order must become one line: %+v / %+v", after.Orders, after.Lines)
	}

	tc.do(http.MethodGet, "/api/vendor-checks?month=2026", nil, http.StatusBadRequest, nil)
	tc.do(http.MethodGet, "/api/vendor-checks/statement?month=2026-12", nil, http.StatusBadRequest, nil)
}

func TestVendorCheckKeepsProgressPaysOnceAndUndoes(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.useProductionPool()
	tc.login()
	lin, wang := tc.newCase("林宅"), tc.newCase("王宅")
	first, second, left := tc.billed(lin, tileShop, "2026-11-20", 3000), tc.billed(wang, tileShop, "2026-12-01", 12000), tc.billed(wang, tileShop, "2026-12-01", 500)
	tc.do(http.MethodPut, "/api/cash-balance", map[string]any{"amount": 100000}, http.StatusOK, nil)
	profit := tc.read(fmt.Sprintf("/api/cases/%d/payments", wang))
	progress := store.VendorCheckInput{Vendor: tileShop, Month: "2026-12", Total: amountOf(16500), Lines: []store.VendorCheckLineInput{
		{ExpenseID: first.ID, Ticked: true}, {ExpenseID: second.ID, Ticked: true, VendorAmount: amountOf(13500)}, {ExpenseID: left.ID}, {ExpenseID: 999999, Ticked: true},
	}, Asks: []store.VendorAsk{{What: "運費", Amount: 700, On: "2026-12-05"}}}
	tc.saveVendorCheck(progress)
	tc.saveVendorCheck(progress)
	kept := tc.vendorStatement(tileShop)
	if *kept.Total != 16500 || len(kept.Asks) != 1 || !kept.Lines[0].Ticked || *kept.Lines[1].VendorAmount != 13500 || kept.Lines[2].Ticked {
		t.Fatalf("kept = %+v", kept)
	}
	if summary := tc.vendorMonth("2026-12").Vendors[0]; !summary.Started || summary.Ticked != 2 {
		t.Fatalf("summary = %+v", summary)
	}
	if tc.read(fmt.Sprintf("/api/cases/%d/payments", wang)) != profit {
		t.Fatal("checking a statement must not change the money of a case")
	}

	wrong := vendorPayment(first, second)
	wrong.Total = 16500
	tc.payVendorCheck(wrong, http.StatusBadRequest)
	stale := vendorPayment(first, second)
	stale.Expenses[1].Amount, stale.Total = 13500, 16500
	tc.payVendorCheck(stale, http.StatusConflict)
	other := vendorPayment(tc.billed(lin, "阿明", "2026-12-01", 100))
	tc.payVendorCheck(other, http.StatusConflict)
	future := vendorPayment(first)
	future.PaidOn = "2026-12-20"
	tc.payVendorCheck(future, http.StatusBadRequest)

	var taps sync.WaitGroup
	for range 4 {
		taps.Go(func() { tc.payVendorCheck(vendorPayment(first, second), http.StatusOK) })
	}
	taps.Wait()
	paid := tc.vendorStatement(tileShop)
	if len(paid.Paid) != 1 || paid.Paid[0].Total != 15000 || paid.Paid[0].Count != 2 || paid.Paid[0].Method != store.VendorPaidByCheque || paid.Total != nil {
		t.Fatalf("paid = %+v", paid)
	}
	if now := tc.expenseNow(second); !now.Paid || now.PaidOn != "2026-12-01" || tc.expenseNow(left).Paid {
		t.Fatalf("paid expense = %+v", now)
	}
	tc.expectCashBalance("one payment for the shop", 0, 15000, 85000, 2)

	tc.saveVendorCheck(store.VendorCheckInput{Vendor: tileShop, Month: "2026-12", Lines: []store.VendorCheckLineInput{{ExpenseID: left.ID, Ticked: true}}})
	undo := fmt.Sprintf("/api/vendor-checks/%d/undo", paid.Paid[0].ID)
	var undone store.VendorStatement
	tc.do(http.MethodPost, undo, nil, http.StatusOK, &undone)
	tc.do(http.MethodPost, undo, nil, http.StatusOK, nil)
	if len(undone.Paid) != 0 || !undone.Lines[0].Ticked || !undone.Lines[2].Ticked || *undone.Total != 15000 || len(undone.Asks) != 1 {
		t.Fatalf("undone = %+v", undone)
	}
	if now := tc.expenseNow(second); now.Paid || now.ExpectedPayOn != "2027-01-05" {
		t.Fatalf("undo must bring the expense back: %+v", now)
	}

	again := tc.payVendorCheck(vendorPayment(first, second), http.StatusOK)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", first.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/vendor-checks/%d/undo", again.Paid[0].ID), nil, http.StatusConflict, nil)
	tc.do(http.MethodPost, "/api/vendor-checks/987654/undo", nil, http.StatusNotFound, nil)

	tc.saveVendorCheck(store.VendorCheckInput{Vendor: tileShop, Month: "2026-12"})
	if summary := tc.vendorMonth("2026-12").Vendors[0]; summary.Started || summary.PaidSum != 15000 {
		t.Fatalf("an empty check must be forgotten: %+v", summary)
	}
}

func TestVendorCheckRejectsWhatItCannotKeep(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	for _, input := range []store.VendorCheckInput{
		{Month: "2026-12"},
		{Vendor: tileShop, Month: "12 月"},
		{Vendor: tileShop, Month: "2026-12", Total: amountOf(-1)},
		{Vendor: tileShop, Month: "2026-12", Asks: []store.VendorAsk{{What: strings.Repeat("運", 101), Amount: 1}}},
		{Vendor: tileShop, Month: "2026-12", Asks: []store.VendorAsk{{What: "運費"}}},
		{Vendor: tileShop, Month: "2026-12", Asks: []store.VendorAsk{{What: "運費", Amount: 1, On: "昨天"}}},
	} {
		tc.do(http.MethodPut, "/api/vendor-checks", input, http.StatusBadRequest, nil)
	}
}
