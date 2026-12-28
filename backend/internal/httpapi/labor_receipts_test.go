package httpapi

import (
	"fmt"
	"net/http"
	"sync"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) makeLaborReceipt(input store.LaborReceiptInput) store.LaborReceiptDesk {
	tc.t.Helper()
	var desk store.LaborReceiptDesk
	tc.do(http.MethodPost, "/api/labor-receipts", input, http.StatusCreated, &desk)
	return desk
}

func (tc *testClient) laborReceiptDraft(expense store.Expense) store.LaborReceiptDesk {
	tc.t.Helper()
	var desk store.LaborReceiptDesk
	tc.do(http.MethodGet, fmt.Sprintf("/api/labor-receipts/draft?expense=%d", expense.ID), nil, http.StatusOK, &desk)
	return desk
}

func (tc *testClient) laborReceipt(id int64) store.LaborReceiptDesk {
	tc.t.Helper()
	var desk store.LaborReceiptDesk
	tc.do(http.MethodGet, fmt.Sprintf("/api/labor-receipts/%d", id), nil, http.StatusOK, &desk)
	return desk
}

func (tc *testClient) paidExpense(caseID int64, payee string, amount int64, paidOn string) store.Expense {
	tc.t.Helper()
	return tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-20", Payee: payee, Trade: "水電", Amount: amount, Paid: true, PaidOn: paidOn})
}

func laborReceiptOf(name string, expenses ...store.Expense) store.LaborReceiptInput {
	input := store.LaborReceiptInput{Name: name}
	for _, expense := range expenses {
		input.Lines = append(input.Lines, store.LaborReceiptLine{ExpenseID: expense.ID, Amount: expense.Amount, Work: "水電配管"})
	}
	return input
}

func TestLaborReceiptGathersOnePaymentAcrossCases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/labor-receipts/1", nil, http.StatusUnauthorized, nil)
	tc.login()
	lin, wang := tc.newCase("林宅"), tc.newCase("王宅")
	tc.newContact(store.CrewContactInput{Name: "陳大明", Aliases: []string{"阿明"}})
	first := tc.paidExpense(lin, "阿明", 30000, "2026-11-25")
	second := tc.paidExpense(wang, "陳大明", 6000, "2026-11-25")
	tc.paidExpense(wang, "陳大明", 7000, "2026-11-26")
	tc.paidExpense(wang, "阿華", 8000, "2026-11-25")
	tc.addExpense(wang, store.ExpenseInput{SpentOn: "2026-11-20", Payee: "陳大明", Amount: 900, Paid: true, PaidOn: "2026-11-25", InvoiceNo: "AB-12345678"})

	draft := tc.laborReceiptDraft(first)
	if draft.Name != "陳大明" || draft.PaidOn != "2026-11-25" || draft.Receipt != nil || len(draft.Choices) != 2 {
		t.Fatalf("draft = %+v", draft)
	}
	if draft.Choices[0].CaseName != "林宅" || draft.Choices[1].ExpenseID != second.ID || draft.Choices[0].LaborReceipt != nil {
		t.Fatalf("choices = %+v", draft.Choices)
	}

	withheld, supplement := int64(3600), int64(759)
	input := laborReceiptOf(" 陳大明 ", first, second)
	input.Withholding, input.Supplement = &withheld, &supplement
	made := tc.makeLaborReceipt(input)
	receipt := made.Receipt
	if receipt.Name != "陳大明" || receipt.Total != 36000 || *receipt.Withholding != 3600 || *receipt.Supplement != 759 || receipt.Changed || receipt.ReturnedAt != nil || len(receipt.Lines) != 2 {
		t.Fatalf("receipt = %+v", receipt)
	}

	tc.do(http.MethodPost, "/api/labor-receipts", laborReceiptOf("陳大明", second), http.StatusConflict, nil)
	if mark := tc.laborReceiptDraft(second).Choices[1].LaborReceipt; mark == nil || mark.ID != receipt.ID || mark.Returned {
		t.Fatalf("the second payment is not marked: %+v", mark)
	}
	if mark := tc.expenseNow(first).LaborReceipt; mark == nil || mark.ID != receipt.ID {
		t.Fatalf("the case expense is not marked: %+v", mark)
	}
}

func TestLaborReceiptIsMadeOnceWhenTappedTwice(t *testing.T) {
	t.Parallel()
	tc := newBackupTestEnv(t)
	tc.login()
	expense := tc.paidExpense(tc.newCase("林宅"), "阿明", 30000, "2026-11-25")
	var wait sync.WaitGroup
	for range 4 {
		wait.Go(func() { _, _ = tc.store.CreateLaborReceipt(t.Context(), laborReceiptOf("阿明", expense)) })
	}
	wait.Wait()
	var made int
	if err := tc.db.QueryRow(`SELECT COUNT(*) FROM labor_receipts`).Scan(&made); err != nil || made != 1 {
		t.Fatalf("made %d receipts, %v", made, err)
	}
}

func TestLaborReceiptRefusesPaymentsThatDoNotBelongTogether(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lin := tc.newCase("林宅")
	first := tc.paidExpense(lin, "阿明", 30000, "2026-11-25")
	otherDay := tc.paidExpense(lin, "阿明", 6000, "2026-11-26")
	otherPerson := tc.paidExpense(lin, "阿華", 6000, "2026-11-25")
	unpaid := tc.unpaidExpense(lin, "阿明", 6000, "")
	invoiced := tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-11-20", Payee: "阿明", Amount: 900, Paid: true, PaidOn: "2026-11-25", InvoiceNo: "AB-12345678"})
	tc.do(http.MethodGet, fmt.Sprintf("/api/labor-receipts/draft?expense=%d", unpaid.ID), nil, http.StatusConflict, nil)
	tc.do(http.MethodGet, "/api/labor-receipts/draft?expense=x", nil, http.StatusNotFound, nil)
	for name, expenses := range map[string][]store.Expense{"another day": {first, otherDay}, "another person": {first, otherPerson}, "unpaid": {unpaid}, "invoiced": {first, invoiced}} {
		t.Run(name, func(t *testing.T) {
			tc.do(http.MethodPost, "/api/labor-receipts", laborReceiptOf("阿明", expenses...), http.StatusConflict, nil)
		})
	}
	oldAmount := laborReceiptOf("阿明", first)
	oldAmount.Lines[0].Amount = 29000
	tc.do(http.MethodPost, "/api/labor-receipts", oldAmount, http.StatusConflict, nil)
	tc.do(http.MethodPost, "/api/labor-receipts", laborReceiptOf("  ", first), http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/labor-receipts", laborReceiptOf("阿明"), http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/labor-receipts", laborReceiptOf("阿明", first, first), http.StatusBadRequest, nil)
	for _, held := range [][2]int64{{-1, 0}, {30001, 0}, {20000, 10001}} {
		input := laborReceiptOf("阿明", first)
		input.Withholding, input.Supplement = &held[0], &held[1]
		tc.do(http.MethodPost, "/api/labor-receipts", input, http.StatusBadRequest, nil)
	}
}

func TestLaborReceiptComesBackSignedAndCanBeTakenBack(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	expense := tc.paidExpense(tc.newCase("林宅"), "阿明", 30000, "2026-11-25")
	id := tc.makeLaborReceipt(laborReceiptOf("阿明", expense)).Receipt.ID
	path := fmt.Sprintf("/api/labor-receipts/%d", id)

	var desk store.LaborReceiptDesk
	tc.do(http.MethodPost, path+"/returned", nil, http.StatusOK, &desk)
	if desk.Receipt.ReturnedAt == nil {
		t.Fatalf("receipt = %+v", desk.Receipt)
	}
	renamed := laborReceiptOf("陳大明", expense)
	tc.do(http.MethodPut, path, renamed, http.StatusConflict, nil)
	tc.do(http.MethodPost, path+"/waiting", nil, http.StatusOK, &desk)
	if desk.Receipt.ReturnedAt != nil {
		t.Fatalf("receipt = %+v", desk.Receipt)
	}
	tc.do(http.MethodPut, path, renamed, http.StatusOK, &desk)
	if desk.Receipt.Name != "陳大明" || desk.Receipt.ID != id || len(desk.Receipt.Lines) != 1 {
		t.Fatalf("receipt = %+v", desk.Receipt)
	}
	tc.do(http.MethodDelete, path, nil, http.StatusNoContent, nil)
	tc.do(http.MethodPost, path+"/returned", nil, http.StatusNotFound, nil)
	tc.do(http.MethodPut, path, renamed, http.StatusNotFound, nil)
	if mark := tc.expenseNow(expense).LaborReceipt; mark == nil || mark.ID != 0 {
		t.Fatalf("a voided receipt must leave the payment open for a new one: %+v", mark)
	}
}

func TestLaborReceiptSaysWhenThePaymentChangedAfterwards(t *testing.T) {
	t.Parallel()
	tc := newBackupTestEnv(t)
	tc.login()
	lin := tc.newCase("林宅")
	first := tc.paidExpense(lin, "阿明", 30000, "2026-11-25")
	second := tc.paidExpense(lin, "阿明", 6000, "2026-11-25")
	id := tc.makeLaborReceipt(laborReceiptOf("阿明", first, second)).Receipt.ID

	later := first.ExpenseInput
	later.PaidOn, later.Amount = "2026-11-27", 31000
	tc.do(http.MethodPut, fmt.Sprintf("/api/expenses/%d", first.ID), later, http.StatusOK, &first)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", second.ID), nil, http.StatusNoContent, nil)
	desk := tc.laborReceipt(id)
	if !desk.Receipt.Changed || desk.Receipt.Total != 36000 || desk.Receipt.PaidOn != "2026-11-25" || desk.PaidOn != "2026-11-27" || len(desk.Choices) != 1 {
		t.Fatalf("desk = %+v, receipt = %+v", desk, desk.Receipt)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/labor-receipts/%d", id), laborReceiptOf("阿明", first), http.StatusOK, &desk)
	if desk.Receipt.Changed || desk.Receipt.Total != 31000 || desk.Receipt.PaidOn != "2026-11-27" {
		t.Fatalf("receipt = %+v", desk.Receipt)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", first.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/labor-receipts/%d", id), nil, http.StatusNotFound, nil)
	tc.expectNoLaborReceipts()
}

func (tc backupTestEnv) expectNoLaborReceipts() {
	tc.t.Helper()
	var left int
	if err := tc.db.QueryRow(`SELECT COUNT(*) FROM labor_receipts`).Scan(&left); err != nil || left != 0 {
		tc.t.Fatalf("%d receipts left, %v", left, err)
	}
}

func TestDeletingACaseKeepsTheReceiptOfOtherCases(t *testing.T) {
	t.Parallel()
	tc := newBackupTestEnv(t)
	tc.login()
	lin, wang := tc.newCase("林宅"), tc.newCase("王宅")
	shared := tc.makeLaborReceipt(laborReceiptOf("阿明", tc.paidExpense(lin, "阿明", 30000, "2026-11-25"), tc.paidExpense(wang, "阿明", 6000, "2026-11-25")))
	for _, step := range []struct {
		caseID int64
		status int
	}{{lin, http.StatusOK}, {wang, http.StatusNotFound}} {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", step.caseID), nil, http.StatusOK, nil)
		tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", step.caseID), nil, http.StatusNoContent, nil)
		tc.do(http.MethodGet, fmt.Sprintf("/api/labor-receipts/%d", shared.Receipt.ID), nil, step.status, nil)
	}
	tc.expectNoLaborReceipts()
}

func TestReportsShowWhichLaborReceiptsAreNotSigned(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lin := tc.newCase("林宅")
	tc.newContact(store.CrewContactInput{Name: "陳大明", Aliases: []string{"阿明"}})
	first, second := tc.paidExpense(lin, "阿明", 30000, "2026-11-25"), tc.paidExpense(lin, "阿明", 6000, "2026-11-25")
	third := tc.paidExpense(lin, "阿明", 7000, "2026-11-26")
	tc.paidExpense(lin, "冠軍建材", 9000, "2026-11-26")
	waiting := tc.makeLaborReceipt(laborReceiptOf("陳大明", first, second)).Receipt.ID
	signed := tc.makeLaborReceipt(laborReceiptOf("陳大明", third)).Receipt.ID
	tc.do(http.MethodPost, fmt.Sprintf("/api/labor-receipts/%d/returned", signed), nil, http.StatusOK, nil)

	var check store.YearEndCheck
	tc.do(http.MethodGet, "/api/reports/year-end?year=2026", nil, http.StatusOK, &check)
	if check.LaborReceiptsMade != 2 || check.UnsignedLaborReceipts.Count != 1 || check.UnsignedLaborReceipts.Amount != 36000 {
		t.Fatalf("year end = %d made, %+v", check.LaborReceiptsMade, check.UnsignedLaborReceipts)
	}
	if got := check.UnsignedLaborReceipts.Items[0]; got != (store.YearEndLaborReceipt{ReceiptID: waiting, Payee: "陳大明", PaidOn: "2026-11-25", Count: 2, Amount: 36000}) {
		t.Fatalf("unsigned = %+v", got)
	}

	var payees store.PayeeAnnual
	tc.do(http.MethodGet, "/api/reports/payees?year=2026", nil, http.StatusOK, &payees)
	crew, supplier := payees.Payees[0], payees.Payees[1]
	if crew.Expenses[0].LaborReceipt.ID != waiting || !crew.Expenses[2].LaborReceipt.Returned || supplier.Expenses[0].LaborReceipt != nil {
		t.Fatalf("payees = %+v", payees.Payees)
	}

	var overview store.ReceivablesOverview
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &overview)
	for _, paid := range overview.RecentlyPaid {
		if (paid.LaborReceipt == nil) != (paid.Payee == "冠軍建材") {
			t.Fatalf("recently paid = %+v", paid)
		}
	}
}

func TestPayoutKnowsItsLaborReceipt(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	expense := tc.unpaidExpense(tc.newCase("林宅"), "阿明", 30000, "")
	board := tc.startPayouts(expense)
	if board.Payouts[0].Items[0].LaborReceipt != nil {
		t.Fatal("an unpaid item must not offer a labor receipt")
	}
	board = tc.payoutAction(board.Payouts[0].ID, "paid", paidByTransfer, http.StatusOK)
	if mark := board.Payouts[0].Items[0].LaborReceipt; mark == nil || mark.ID != 0 {
		t.Fatalf("mark = %+v", mark)
	}
	receipt := tc.makeLaborReceipt(laborReceiptOf("阿明", expense)).Receipt
	if mark := tc.payoutBoard().Payouts[0].Items[0].LaborReceipt; mark == nil || mark.ID != receipt.ID {
		t.Fatalf("mark = %+v", mark)
	}
}

func TestSampleCaseGetsNoLaborReceipt(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	expense := tc.paidExpense(tc.createSample(), "阿明", 30000, "2026-11-25")
	tc.do(http.MethodGet, fmt.Sprintf("/api/labor-receipts/draft?expense=%d", expense.ID), nil, http.StatusNotFound, nil)
	tc.do(http.MethodPost, "/api/labor-receipts", laborReceiptOf("阿明", expense), http.StatusConflict, nil)
}

func TestLaborReceiptKeepsNamesakesApart(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lin, wang, chen := tc.newCase("林宅"), tc.newCase("王宅"), tc.newCase("陳宅")
	const paidOn = "2026-11-25"
	first, second, third := tc.paidExpense(lin, "陳師傅", 30000, paidOn), tc.paidExpense(chen, "陳師傅", 6000, paidOn), tc.paidExpense(wang, "陳師傅", 9000, paidOn)

	if draft := tc.laborReceiptDraft(first); len(draft.Choices) != 3 || !draft.NameOnly {
		t.Fatalf("only the name is known = %+v", draft)
	}
	beforePhones := tc.makeLaborReceipt(laborReceiptOf("陳師傅", second, third)).Receipt.ID

	tc.visitWithPhone(lin, "水電", "陳師傅", "0911-111-111")
	tc.visitWithPhone(chen, "水電", "陳師傅", "+886 911 111 111")
	tc.visitWithPhone(wang, "水電", "陳師傅", "0922-222-222")
	draft := tc.laborReceiptDraft(first)
	if len(draft.Choices) != 2 || draft.Choices[0].ExpenseID != first.ID || draft.Choices[1].ExpenseID != second.ID || draft.NameOnly {
		t.Fatalf("two phones = %+v", draft)
	}
	if draft := tc.laborReceiptDraft(third); len(draft.Choices) != 1 {
		t.Fatalf("the other one = %+v", draft.Choices)
	}

	made := fmt.Sprintf("/api/labor-receipts/%d", beforePhones)
	tc.do(http.MethodPut, made, laborReceiptOf("陳大明", second, third), http.StatusOK, nil)
	tc.do(http.MethodPut, made, laborReceiptOf("陳大明", third), http.StatusOK, nil)
	tc.do(http.MethodPut, made, laborReceiptOf("陳大明", first, third), http.StatusConflict, nil)
	tc.do(http.MethodPost, "/api/labor-receipts", laborReceiptOf("陳大明", first, second), http.StatusCreated, nil)
	if desk := tc.laborReceipt(beforePhones); len(desk.Choices) != 1 || desk.Receipt.Total != 9000 {
		t.Fatalf("the other receipt = %+v", desk)
	}
}
