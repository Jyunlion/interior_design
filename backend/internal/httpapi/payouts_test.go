package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) payoutBoard() store.PayoutBoard {
	tc.t.Helper()
	var board store.PayoutBoard
	tc.do(http.MethodGet, "/api/payouts", nil, http.StatusOK, &board)
	return board
}

func (tc *testClient) startPayouts(expenses ...store.Expense) store.PayoutBoard {
	tc.t.Helper()
	var board store.PayoutBoard
	tc.do(http.MethodPost, "/api/payouts", payoutsOf(expenses...), http.StatusOK, &board)
	return board
}

func payoutsOf(expenses ...store.Expense) store.PayoutsInput {
	input := store.PayoutsInput{}
	for _, expense := range expenses {
		input.Expenses = append(input.Expenses, store.PayoutExpense{ID: expense.ID, Amount: expense.Amount})
	}
	return input
}

func (tc *testClient) payoutAction(id int64, action string, body any, want int) store.PayoutBoard {
	tc.t.Helper()
	var board store.PayoutBoard
	if want != http.StatusOK {
		tc.do(http.MethodPost, fmt.Sprintf("/api/payouts/%d/%s", id, action), body, want, nil)
		return board
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/payouts/%d/%s", id, action), body, want, &board)
	return board
}

func (tc *testClient) expenseNow(expense store.Expense) store.Expense {
	tc.t.Helper()
	var expenses []store.Expense
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/expenses", expense.CaseID), nil, http.StatusOK, &expenses)
	for _, current := range expenses {
		if current.ID == expense.ID {
			return current
		}
	}
	tc.t.Fatalf("expense %d is gone", expense.ID)
	return store.Expense{}
}

func (tc *testClient) unpaidExpense(caseID int64, payee string, amount int64, expectedPayOn string) store.Expense {
	tc.t.Helper()
	return tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-20", Payee: payee, Trade: "水電", Amount: amount, ExpectedPayOn: expectedPayOn})
}

var paidByTransfer = store.PayoutPaidInput{PaidOn: "2026-12-01"}

func TestPayoutsPayOnePersonAcrossCasesOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/payouts", nil, http.StatusUnauthorized, nil)
	tc.login()
	lin, wang := tc.newCase("林宅"), tc.newCase("王宅")
	ming := tc.newContact(store.CrewContactInput{Name: "阿明", Aliases: []string{"水電阿明"}})
	account := store.CrewBankAccount{BankCode: "822", BankName: "中國信託", AccountNo: "1234-5678-9012", Holder: "王小明"}
	tc.do(http.MethodPut, fmt.Sprintf("/api/crew-contacts/%d/bank-account", ming.ID), account, http.StatusOK, &account)
	first := tc.unpaidExpense(lin, "阿明", 30000, "2026-12-01")
	second := tc.unpaidExpense(wang, "水電阿明", 6000, "2026-12-03")
	store2 := tc.unpaidExpense(wang, "冠軍建材", 8000, "")
	tc.claimOnNewLink(lin, "木作", "阿華", "阿華", 9999, "櫃子")
	tc.do(http.MethodPut, "/api/cash-balance", map[string]any{"amount": 100000}, http.StatusOK, nil)

	board := tc.payoutBoard()
	if board.Today != "2026-12-01" || board.WeekEnd != "2026-12-06" || board.CashNow == nil || *board.CashNow != 100000 || len(board.Payouts) != 0 {
		t.Fatalf("board = %+v", board)
	}
	if len(board.Payees) != 2 || board.Payees[0].Name != "阿明" || len(board.Payees[0].Items) != 2 || board.Payees[0].BankAccount == nil || board.Payees[0].BankAccount.AccountNo != "123456789012" || board.Payees[1].BankAccount != nil {
		t.Fatalf("payees = %+v", board.Payees)
	}
	if len(board.PendingClaims) != 1 || board.PendingClaims[0].Payee != "阿華" || board.PendingClaims[0].Amount != 9999 {
		t.Fatalf("pending claims = %+v", board.PendingClaims)
	}

	board = tc.startPayouts(first, second, store2)
	if len(board.Payouts) != 2 || board.Payouts[0].Total != 36000 || board.Payouts[0].Name != "阿明" || board.Payouts[0].BankAccount == nil {
		t.Fatalf("payouts = %+v", board.Payouts)
	}
	again := tc.startPayouts(first, second, store2)
	if again.Payouts[0].ID != board.Payouts[0].ID || again.Payouts[1].ID != board.Payouts[1].ID {
		t.Fatalf("starting the same list twice changed it: %+v", again.Payouts)
	}
	id := board.Payouts[0].ID

	var taps sync.WaitGroup
	for range 4 {
		taps.Go(func() { tc.payoutAction(id, "paid", paidByTransfer, http.StatusOK) })
	}
	taps.Wait()
	for _, expense := range []store.Expense{first, second} {
		if now := tc.expenseNow(expense); !now.Paid || now.PaidOn != "2026-12-01" {
			t.Fatalf("expense after paying = %+v", now)
		}
	}
	tc.expectCashBalance("one transfer for two expenses", 0, 36000, 64000, 2)
	if left := tc.receivables().PayoutsLeft; left != 1 {
		t.Fatalf("payouts left = %d", left)
	}

	board = tc.payoutAction(id, "undo", nil, http.StatusOK)
	tc.payoutAction(id, "undo", nil, http.StatusOK)
	if board.Payouts[0].PaidAt != nil || board.Payouts[0].Changed {
		t.Fatalf("after undo = %+v", board.Payouts[0])
	}
	if now := tc.expenseNow(second); now.Paid || now.PaidOn != "" || now.ExpectedPayOn != "2026-12-03" {
		t.Fatalf("undo must bring the expected pay date back: %+v", now)
	}
	tc.expectCashBalance("after undo", 0, 0, 100000, 0)

	tc.payoutAction(id, "paid", paidByTransfer, http.StatusOK)
	board = tc.payoutAction(board.Payouts[1].ID, "paid", store.PayoutPaidInput{ByCash: true}, http.StatusOK)
	if !board.Payouts[1].ByCash || board.Payouts[1].PaidOn != "2026-12-01" || len(board.Payees) != 0 {
		t.Fatalf("cash payout = %+v, payees %+v", board.Payouts[1], board.Payees)
	}
	if told := tc.payoutAction(id, "told", nil, http.StatusOK); told.Payouts[0].ToldAt == nil {
		t.Fatalf("told = %+v", told.Payouts[0])
	}
	var finished store.PayoutBoard
	tc.do(http.MethodPost, "/api/payouts/finish", store.PayoutsFinishInput{IDs: []int64{id, board.Payouts[1].ID}}, http.StatusOK, &finished)
	if len(finished.Payouts) != 0 || !tc.expenseNow(first).Paid {
		t.Fatalf("finished = %+v", finished)
	}
	tc.payoutAction(id, "paid", paidByTransfer, http.StatusNotFound)
}

func TestPayoutsRefuseExpensesThatChangedMeanwhile(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	changed, paid, deleted, kept := tc.unpaidExpense(caseID, "改過的", 1000, ""), tc.unpaidExpense(caseID, "付過的", 2000, ""), tc.unpaidExpense(caseID, "刪掉的", 3000, ""), tc.unpaidExpense(caseID, "刪掉的", 500, "")
	board := tc.startPayouts(changed, paid, deleted, kept)
	ids := map[string]int64{}
	for _, payout := range board.Payouts {
		ids[payout.Name] = payout.ID
	}
	input := changed.ExpenseInput
	input.Amount = 1500
	tc.do(http.MethodPut, fmt.Sprintf("/api/expenses/%d", changed.ID), input, http.StatusOK, nil)
	tc.do(http.MethodPost, "/api/expenses/paid", store.MarkExpensesPaidInput{IDs: []int64{paid.ID}}, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", deleted.ID), nil, http.StatusNoContent, nil)

	for _, id := range ids {
		tc.payoutAction(id, "paid", paidByTransfer, http.StatusConflict)
	}
	if tc.expenseNow(changed).Paid || tc.expenseNow(kept).Paid {
		t.Fatal("a refused payout must not record anything")
	}
	board = tc.payoutBoard()
	if len(board.Payouts) != 2 || !board.Payouts[0].Changed || !board.Payouts[1].Changed {
		t.Fatalf("board after the changes = %+v", board.Payouts)
	}
	for _, name := range []string{"改過的", "刪掉的"} {
		board = tc.payoutAction(ids[name], "refresh", nil, http.StatusOK)
	}
	if board.Payouts[0].Changed || board.Payouts[0].Total != 1500 || board.Payouts[1].Changed || board.Payouts[1].Total != 500 {
		t.Fatalf("refreshed = %+v", board.Payouts)
	}
	tc.payoutAction(ids["改過的"], "paid", paidByTransfer, http.StatusOK)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", changed.ID), nil, http.StatusNoContent, nil)
	tc.payoutAction(ids["改過的"], "undo", nil, http.StatusConflict)
	tc.do(http.MethodPost, "/api/payouts", payoutsOf(paid), http.StatusConflict, nil)
	tc.do(http.MethodPost, "/api/payouts", store.PayoutsInput{}, http.StatusBadRequest, nil)
	tc.payoutAction(ids["刪掉的"], "paid", store.PayoutPaidInput{PaidOn: "2026-12-02"}, http.StatusBadRequest)

	var dropped store.PayoutBoard
	tc.do(http.MethodDelete, fmt.Sprintf("/api/payouts/%d", ids["刪掉的"]), nil, http.StatusOK, &dropped)
	if len(dropped.Payouts) != 0 || tc.expenseNow(kept).Paid {
		t.Fatalf("dropped = %+v", dropped.Payouts)
	}
}

func TestPayoutsKeepWhatIsPaidWhenTheListChanges(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	a, b, c := tc.unpaidExpense(caseID, "甲", 1000, ""), tc.unpaidExpense(caseID, "乙", 2000, ""), tc.unpaidExpense(caseID, "丙", 3000, "")
	board := tc.startPayouts(a, b)
	tc.payoutAction(board.Payouts[0].ID, "paid", paidByTransfer, http.StatusOK)
	board = tc.startPayouts(b, c)
	if len(board.Payouts) != 3 || board.Payouts[0].PaidAt == nil || board.Payouts[1].Name != "乙" || board.Payouts[2].Name != "丙" {
		t.Fatalf("payouts = %+v", board.Payouts)
	}
	for _, payout := range board.Payouts[1:] {
		tc.payoutAction(payout.ID, "paid", paidByTransfer, http.StatusOK)
	}
	*tc.clock = tc.clock.Add(72 * time.Hour)
	tc.login()
	if board = tc.payoutBoard(); len(board.Payouts) != 0 {
		t.Fatalf("a finished round must not come back days later: %+v", board.Payouts)
	}
}

func TestCrewBankAccountIsCheckedAndStaysWithTheContact(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	ming := tc.newContact(store.CrewContactInput{Name: "阿明"})
	path := fmt.Sprintf("/api/crew-contacts/%d/bank-account", ming.ID)
	good := store.CrewBankAccount{BankCode: "700", BankName: "中華郵政", AccountNo: "0001234 5678901", Holder: "王小明"}
	for _, change := range []func(*store.CrewBankAccount){
		func(a *store.CrewBankAccount) { a.BankCode = "70" },
		func(a *store.CrewBankAccount) { a.AccountNo = "12AB" },
		func(a *store.CrewBankAccount) { a.Holder = strings.Repeat("名", 41) },
	} {
		wrong := good
		change(&wrong)
		tc.do(http.MethodPut, path, wrong, http.StatusBadRequest, nil)
	}
	tc.anonymous().do(http.MethodPut, path, good, http.StatusUnauthorized, nil)
	tc.do(http.MethodPut, path, good, http.StatusOK, nil)
	tc.do(http.MethodPut, "/api/crew-contacts/999999/bank-account", good, http.StatusNotFound, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/crew-contacts/%d", ming.ID), store.CrewContactInput{Name: "阿明師傅"}, http.StatusOK, nil)
	if kept := tc.crewContactDetail(ming.ID).BankAccount; kept == nil || kept.AccountNo != "00012345678901" {
		t.Fatalf("account after renaming the crew = %+v", kept)
	}
	caseID := tc.newCase("林宅")
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明師傅", Amount: 1000, Paid: true})
	for _, export := range []string{fmt.Sprintf("/api/cases/%d/export", caseID), "/api/crew-contacts", "/api/ledger.csv?month=2026-12", "/api/reports/payees?year=2026", "/api/reports/payees.csv?year=2026"} {
		if strings.Contains(tc.rawGet(export), "00012345678901") {
			t.Errorf("%s shows the bank account", export)
		}
	}
	tc.do(http.MethodDelete, path, nil, http.StatusNoContent, nil)
	if tc.crewContactDetail(ming.ID).BankAccount != nil {
		t.Fatal("the account is still there")
	}
}

func TestExpenseStatementFindsOneTransferForSeveralExpenses(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	first, second := tc.unpaidExpense(caseID, "阿明", 30000, ""), tc.unpaidExpense(caseID, "阿明", 6000, "")
	board := tc.startPayouts(first, second)
	tc.payoutAction(board.Payouts[0].ID, "paid", paidByTransfer, http.StatusOK)
	line := tc.matchExpenseStatement("2026/12/01 跨行轉出 36,000 100,000 阿明").Lines[0]
	if line.Status != domain.ExpenseRecorded || line.Recorded != nil || len(line.Together) != 2 {
		t.Fatalf("line = %+v", line)
	}
	if other := tc.matchExpenseStatement("2026/12/01 跨行轉出 35,000 100,000 阿明").Lines[0]; other.Status != domain.ExpenseMissing {
		t.Fatalf("another amount = %+v", other)
	}
}

func TestPaymentsWithoutAnInvoiceAreMarkedBeforeTheyArePaid(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lin := tc.newCase("林宅")
	ming := tc.unpaidExpense(lin, "阿明", 30000, "2026-12-01")
	supplier := tc.unpaidExpense(lin, "冠軍建材", 30000, "2026-12-01")
	invoiced := tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-11-20", Payee: "阿華", Amount: 30000, InvoiceNo: "AB-12345678"})
	want := map[int64]bool{ming.ID: true, supplier.ID: false, invoiced.ID: false}

	board := tc.payoutBoard()
	var overview store.ReceivablesOverview
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
	listed := overview.Payables
	for _, payee := range board.Payees {
		listed = append(listed, payee.Items...)
	}
	for _, payout := range tc.startPayouts(ming, supplier, invoiced).Payouts {
		listed = append(listed, payout.Items...)
	}
	if len(listed) != 9 {
		t.Fatalf("listed %d payables, want 9", len(listed))
	}
	for _, item := range listed {
		if item.MayWithhold != want[item.ExpenseID] {
			t.Errorf("%s: mayWithhold = %v", item.Payee, item.MayWithhold)
		}
	}
	for _, expense := range []store.Expense{ming, supplier, invoiced} {
		if tc.expenseNow(expense).MayWithhold != want[expense.ID] {
			t.Errorf("the case page marks %s wrongly", expense.Payee)
		}
	}

	for _, payout := range tc.payoutBoard().Payouts {
		tc.payoutAction(payout.ID, "paid", paidByTransfer, http.StatusOK)
	}
	for _, payout := range tc.payoutBoard().Payouts {
		if payout.Items[0].MayWithhold {
			t.Errorf("%s is already paid", payout.Name)
		}
	}
}

func TestPaymentsReachingTheLimitTogetherSayTheCombinedAmount(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lin, wang := tc.newCase("林宅"), tc.newCase("王宅")
	tc.newContact(store.CrewContactInput{Name: "阿明", Aliases: []string{"水電阿明"}})
	first, second := tc.unpaidExpense(lin, "阿明", 12000, "2026-12-01"), tc.unpaidExpense(wang, "水電阿明", 9000, "2026-12-01")
	third := tc.unpaidExpense(wang, "阿明", 15000, "")
	tc.addExpense(wang, store.ExpenseInput{SpentOn: "2026-11-20", Payee: "阿明", Amount: 9000, ExpectedPayOn: "2026-12-01", InvoiceNo: "AB-12345678"})
	materials := []store.Expense{tc.unpaidExpense(lin, "冠軍建材", 12000, "2026-12-01"), tc.unpaidExpense(lin, "冠軍建材", 12000, "2026-12-01")}

	check := func(when string, want map[int64]store.SameDayPayments) {
		t.Helper()
		var overview store.ReceivablesOverview
		tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
		board := tc.payoutBoard()
		listed := overview.Payables
		for _, payee := range board.Payees {
			listed = append(listed, payee.Items...)
		}
		for _, payout := range board.Payouts {
			listed = append(listed, payout.Items...)
		}
		for _, expense := range append([]store.Expense{first, second, third}, materials...) {
			listed = append(listed, store.Payable{ExpenseID: expense.ID, SameDay: tc.expenseNow(expense).SameDay})
		}
		seen := map[int64]bool{}
		for _, item := range listed {
			var got store.SameDayPayments
			if item.SameDay != nil {
				got = *item.SameDay
			}
			if got != want[item.ExpenseID] {
				t.Errorf("%s: expense %d says %+v, want %+v", when, item.ExpenseID, got, want[item.ExpenseID])
			}
			seen[item.ExpenseID] = true
		}
		if len(seen) != 6 {
			t.Errorf("%s: saw %d expenses, want 6", when, len(seen))
		}
	}
	two := store.SameDayPayments{PayOn: "2026-12-01", Count: 2, Total: 21000}
	three := store.SameDayPayments{PayOn: "2026-12-01", Count: 3, Total: 36000}
	check("both due today", map[int64]store.SameDayPayments{first.ID: two, second.ID: two, third.ID: three})

	board := tc.startPayouts(first)
	tc.payoutAction(board.Payouts[0].ID, "paid", paidByTransfer, http.StatusOK)
	check("one already paid today", map[int64]store.SameDayPayments{second.ID: two, third.ID: three})
}
