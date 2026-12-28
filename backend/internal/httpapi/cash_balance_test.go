package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) enterCashBalance(amount int64) store.CashBalance {
	tc.t.Helper()
	var balance store.CashBalance
	tc.do(http.MethodPut, "/api/cash-balance", map[string]any{"amount": amount}, http.StatusOK, &balance)
	return balance
}

func (tc *testClient) expectCashBalance(when string, moneyIn, moneyOut, now int64, moves int) store.CashBalance {
	tc.t.Helper()
	balance := tc.cashFlow("", http.StatusOK).Balance
	if balance == nil {
		tc.t.Fatalf("%s: no balance", when)
	}
	if balance.MoneyIn != moneyIn || balance.MoneyOut != moneyOut || balance.Now != now || len(balance.Moves) != moves {
		tc.t.Fatalf("%s: balance = %+v, want in %d, out %d, now %d, %d moves", when, *balance, moneyIn, moneyOut, now, moves)
	}
	return *balance
}

func (tc *testClient) atDay(day int) {
	tc.t.Helper()
	*tc.clock = time.Date(2026, 12, day, 3, 0, 0, 0, time.UTC)
	tc.login()
}

func paidExpense(paidOn string, amount int64) store.ExpenseInput {
	return store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: amount, Paid: true, PaidOn: paidOn}
}

func TestCashBalanceFollowsEveryKindOfRecord(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodPut, "/api/cash-balance", map[string]any{"amount": 1}, http.StatusUnauthorized, nil)
	tc.login()
	for _, body := range []map[string]any{{}, {"amount": 2_000_000_000_000}, {"amount": 1, "extra": true}} {
		tc.do(http.MethodPut, "/api/cash-balance", body, http.StatusBadRequest, nil)
	}
	if balance := tc.cashFlow("", http.StatusOK).Balance; balance != nil {
		t.Fatalf("balance before anything was entered = %+v", balance)
	}

	caseID := tc.caseWithConfirmedQuote(1000000)
	ms := tc.setMilestones(caseID, 400000, 600000)
	unpaid := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "冠軍建材", Amount: 20000})
	tc.addDeposit(caseID, map[string]any{"payee": "舊社區", "amount": 9000, "paidOn": "2026-11-01"})

	tc.atDay(10)
	if entered := tc.enterCashBalance(200000); entered.Now != 200000 || entered.EnteredOn != "2026-12-10" || entered.Check != "" {
		t.Fatalf("entered = %+v", entered)
	}

	tc.atDay(12)
	tc.recordPayment(ms[0].ID, 400000, "2026-12-11", "")
	tc.recordPayment(ms[1].ID, 36000, "2026-12-12", "")
	tc.do(http.MethodPost, "/api/expenses/paid", store.MarkExpensesPaidInput{IDs: []int64{unpaid.ID}, PaidOn: "2026-12-11"}, http.StatusOK, nil)
	advance := paidExpense("2026-12-12", 6000)
	advance.Reimbursable = true
	tc.addExpense(caseID, advance)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-12", Payee: "還沒付的", Amount: 70000})
	deposit := tc.addDeposit(caseID, map[string]any{"payee": "管委會", "amount": 30000, "paidOn": "2026-12-11"})
	tc.addDeposit(caseID, map[string]any{"payee": "下週才付", "amount": 5000, "paidOn": "2026-12-14"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/deposits/%d/refund", deposit.ID), store.DepositRefundInput{RefundedOn: "2026-12-12", RefundedAmount: 27000}, http.StatusOK, nil)
	tc.expectCashBalance("after payments, a paid bill, an advance and a deposit", 463000, 56000, 607000, 6)

	tc.do(http.MethodPost, fmt.Sprintf("/api/deposits/%d/expense", deposit.ID), store.ExpenseInput{SpentOn: "2026-12-12", Payee: "管委會", Amount: 3000, Paid: true, PaidOn: "2026-12-12"}, http.StatusCreated, nil)
	tc.expectCashBalance("the withheld deposit already left with the deposit", 463000, 56000, 607000, 6)

	tc.atDay(14)
	tc.expectCashBalance("the deposit of today", 463000, 61000, 602000, 7)
}

func TestCashBalanceNeverCountsTheSameMoneyTwice(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(1000000)
	ms := tc.setMilestones(caseID, 100000, 100000, 100000, 100000, 600000)
	tc.atDay(10)
	tc.recordPayment(ms[0].ID, 100000, "2026-12-10", "")
	tc.addExpense(caseID, paidExpense("2026-12-10", 7000))
	tc.enterCashBalance(200000)
	tc.expectCashBalance("same day, recorded before the balance", 0, 0, 200000, 0)

	tc.recordPayment(ms[1].ID, 100000, "2026-12-10", "")
	tc.expectCashBalance("same day, recorded after the balance", 100000, 0, 300000, 1)

	tc.atDay(12)
	late := tc.recordPayment(ms[2].ID, 100000, "2026-12-09", "")
	tc.addExpense(caseID, paidExpense("2026-12-08", 9000))
	tc.expectCashBalance("paid before the balance, recorded after it", 100000, 0, 300000, 1)

	remove := func(paymentID int64) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/payment-records/%d/delete", paymentID), store.PaymentRecordDeleteInput{Reason: "記錯"}, http.StatusOK, nil)
	}
	remove(late.Payments[0].ID)
	tc.expectCashBalance("deleting a record from before the balance", 100000, 0, 300000, 1)

	first := tc.milestones(caseID)[0]
	remove(first.Payments[0].ID)
	tc.recordPayment(ms[0].ID, 90000, "2026-12-10", "")
	tc.expectCashBalance("correcting a payment the balance already had", 100000, 0, 300000, 1)

	remove(tc.milestones(caseID)[1].Payments[0].ID)
	tc.expectCashBalance("deleting a payment recorded since", 0, 0, 200000, 0)

	if again := tc.enterCashBalance(180000); again.Now != 180000 || again.EnteredOn != "2026-12-12" || len(again.Moves) != 0 {
		t.Errorf("entered again = %+v, want it to start over", again)
	}
}

func TestCashBalanceTakesOffClientRefunds(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.overpaidCase()
	tc.enterCashBalance(50000)
	refund := tc.recordRefund(caseID, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 3000, Method: store.PaymentMethodCash}, http.StatusCreated)
	tc.expectCashBalance("refund", 0, 3000, 47000, 1)
	tc.do(http.MethodPost, fmt.Sprintf("/api/refunds/%d/delete", refund.ID), store.ClientRefundDeleteInput{Reason: "記錯"}, http.StatusNoContent, nil)
	tc.expectCashBalance("deleted refund", 0, 0, 50000, 0)
}

func TestCashBalanceAsksToBeCheckedAndMovesOffThePhoneOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	move := func(amount int64) store.CashBalance {
		var balance store.CashBalance
		tc.do(http.MethodPut, "/api/cash-balance", map[string]any{"amount": amount, "fromPhone": true}, http.StatusOK, &balance)
		return balance
	}
	if moved := move(120000); moved.Now != 120000 || moved.Check != domain.CashBalanceFromPhone {
		t.Fatalf("moved from the phone = %+v", moved)
	}
	if second := move(5); second.Now != 120000 {
		t.Fatalf("second phone replaced the balance: %+v", second)
	}
	if checked := tc.enterCashBalance(0); checked.Now != 0 || checked.Check != "" {
		t.Fatalf("checked = %+v", checked)
	}
	tc.atDay(15)
	if balance := tc.cashFlow("", http.StatusOK).Balance; balance.Check != "" {
		t.Errorf("after 14 days: check = %q", balance.Check)
	}
	tc.atDay(16)
	if balance := tc.cashFlow("", http.StatusOK).Balance; balance.Check != domain.CashBalanceOld {
		t.Errorf("after 15 days: check = %q", balance.Check)
	}
}

func TestLongOverdueMoneyIsOnlyAnEstimate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(300000)
	ms := tc.setMilestones(caseID, 100000, 200000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", ms[0].ID), nil, http.StatusOK, nil)
	tc.addDeposit(caseID, map[string]any{"payee": "管委會", "amount": 30000, "paidOn": "2026-11-01", "expectedRefundOn": "2026-12-08"})
	receipts := func(on time.Time) map[store.CashFlowKind]store.CashFlowItem {
		*tc.clock = on
		tc.login()
		found := map[store.CashFlowKind]store.CashFlowItem{}
		for _, week := range tc.cashFlow("", http.StatusOK).Weeks {
			for _, item := range week.Items {
				found[item.Kind] = item
			}
		}
		return found
	}
	monthLate := receipts(time.Date(2027, 1, 7, 3, 0, 0, 0, time.UTC))
	for _, kind := range []store.CashFlowKind{store.CashFlowReceivable, store.CashFlowDeposit} {
		if item := monthLate[kind]; item.On != "2027-01-07" || item.Estimated || item.LongOverdueDays != 0 || !item.Overdue {
			t.Errorf("30 days late %s = %+v, want it expected today", kind, item)
		}
	}
	longLate := receipts(time.Date(2027, 1, 8, 3, 0, 0, 0, time.UTC))
	for _, kind := range []store.CashFlowKind{store.CashFlowReceivable, store.CashFlowDeposit} {
		if item := longLate[kind]; item.On != "2027-01-22" || item.OriginalOn != "2026-12-08" || !item.Estimated || item.LongOverdueDays != 31 || !item.Overdue {
			t.Errorf("31 days late %s = %+v, want an estimate two weeks out", kind, item)
		}
	}
}
