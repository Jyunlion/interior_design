package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) settlePayNotices(state string, expenseIDs ...int64) {
	tc.t.Helper()
	tc.do(http.MethodPut, "/api/pay-notices", store.PayNoticesInput{ExpenseIDs: expenseIDs, State: state}, http.StatusNoContent, nil)
}

func (tc *testClient) expectUntold(when string, want ...string) []store.PayNotice {
	tc.t.Helper()
	notices := tc.dayWrapUp().PayNotices
	got := []string{}
	for _, notice := range notices {
		got = append(got, fmt.Sprintf("%s %d", notice.Name, notice.Total))
	}
	if !slices.Equal(got, append([]string{}, want...)) {
		tc.t.Fatalf("%s: not told yet = %v, want %v", when, got, want)
	}
	return notices
}

func (tc *testClient) markPaidOn(paidOn string, expenses ...store.Expense) {
	tc.t.Helper()
	input := store.MarkExpensesPaidInput{PaidOn: paidOn}
	for _, expense := range expenses {
		input.IDs = append(input.IDs, expense.ID)
	}
	tc.do(http.MethodPost, "/api/expenses/paid", input, http.StatusOK, nil)
}

func TestWrapUpListsCrewsPaidButNotTold(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lin, wang := tc.newCase("林宅"), tc.newCase("王宅")
	tc.newContact(store.CrewContactInput{Name: "阿明", Aliases: []string{"水電阿明"}})
	first, second, chen := tc.unpaidExpense(lin, "阿明", 30000, ""), tc.unpaidExpense(wang, "水電阿明", 6000, ""), tc.unpaidExpense(lin, "陳師傅", 5000, "")
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "當場付現的", Amount: 800, Paid: true})
	board := tc.startPayouts(first, second, chen)
	ming, other := board.Payouts[0].ID, board.Payouts[1].ID
	tc.expectUntold("nothing paid yet")

	tc.payoutAction(ming, "paid", paidByTransfer, http.StatusOK)
	tc.payoutAction(other, "paid", store.PayoutPaidInput{ByCash: true}, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", wang), nil, http.StatusOK, nil)
	notices := tc.expectUntold("both paid", "阿明 36000", "陳師傅 5000")
	if notices[0].ByCash || !notices[1].ByCash || notices[0].PaidOn != "2026-12-01" || len(notices[0].Items) != 2 || notices[0].Items[0].CaseArchived || !notices[0].Items[1].CaseArchived {
		t.Fatalf("notices = %+v", notices)
	}

	tc.payoutAction(other, "told", nil, http.StatusOK)
	tc.expectUntold("told on the payment page", "阿明 36000")
	tc.settlePayNotices(store.PayNoticeTold, first.ID)
	if tc.payoutBoard().Payouts[0].ToldAt != nil {
		t.Fatal("half a transfer was told")
	}
	tc.settlePayNotices(store.PayNoticeTold, first.ID, second.ID)
	tc.expectUntold("told from the wrap-up")
	if tc.payoutBoard().Payouts[0].ToldAt == nil {
		t.Fatal("the payment page still asks to tell this crew")
	}
	tc.settlePayNotices(store.PayNoticeWaiting, first.ID, second.ID)
	tc.expectUntold("taken back", "阿明 36000")
	if tc.payoutBoard().Payouts[0].ToldAt != nil {
		t.Fatal("the payment page says told after taking it back")
	}

	tc.payoutAction(ming, "undo", nil, http.StatusOK)
	tc.expectUntold("payment undone")
	tc.payoutAction(ming, "paid", paidByTransfer, http.StatusOK)
	tc.settlePayNotices(store.PayNoticeNotNeeded, first.ID, second.ID)
	tc.expectUntold("no need to tell")

	tc.do(http.MethodPut, "/api/pay-notices", store.PayNoticesInput{ExpenseIDs: []int64{first.ID}, State: "later"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, "/api/pay-notices", store.PayNoticesInput{State: store.PayNoticeTold}, http.StatusBadRequest, nil)
	tc.anonymous().do(http.MethodPut, "/api/pay-notices", store.PayNoticesInput{ExpenseIDs: []int64{first.ID}, State: store.PayNoticeTold}, http.StatusUnauthorized, nil)
}

func TestEndingAPaymentRoundKeepsSkippedCrewsInTheWrapUp(t *testing.T) {
	t.Parallel()
	for noNotice, want := range map[bool][]string{false: {"阿明 1000"}, true: {}} {
		tc := newTestClient(t)
		tc.login()
		board := tc.startPayouts(tc.unpaidExpense(tc.newCase("林宅"), "阿明", 1000, ""))
		id := board.Payouts[0].ID
		tc.payoutAction(id, "paid", paidByTransfer, http.StatusOK)
		tc.do(http.MethodPost, "/api/payouts/finish", store.PayoutsFinishInput{IDs: []int64{id}, NoNotice: noNotice}, http.StatusOK, nil)
		tc.expectUntold(fmt.Sprintf("no notice = %v", noNotice), want...)
	}
}

func TestCrewsPaidOneByOneAreListedForAWeekWithoutShopsOrOldPayments(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.newContact(store.CrewContactInput{Name: "大同工程行"})
	marked, edited := tc.unpaidExpense(caseID, "阿明", 1000, ""), tc.unpaidExpense(caseID, "阿華", 2000, "")
	tc.markPaidOn("2026-12-01", marked, tc.unpaidExpense(caseID, "冠軍建材", 3000, ""), tc.unpaidExpense(caseID, "大同工程行", 4000, ""))
	tc.markPaidOn("2026-11-23", tc.unpaidExpense(caseID, "很久以前付的", 5000, ""))
	input := edited.ExpenseInput
	input.Paid, input.PaidOn = true, "2026-12-01"
	path := fmt.Sprintf("/api/expenses/%d", edited.ID)
	tc.do(http.MethodPut, path, input, http.StatusOK, nil)
	tc.expectUntold("marked and edited", "阿明 1000", "阿華 2000", "大同工程行 4000")

	tc.settlePayNotices(store.PayNoticeTold, edited.ID)
	input.Note = "補寫備註"
	tc.do(http.MethodPut, path, input, http.StatusOK, nil)
	tc.expectUntold("editing a told payment", "阿明 1000", "大同工程行 4000")

	*tc.clock = tc.clock.AddDate(0, 0, 7)
	tc.login()
	tc.expectUntold("a week later", "阿明 1000", "大同工程行 4000")
	*tc.clock = tc.clock.AddDate(0, 0, 1)
	tc.expectUntold("more than a week later")
}

func TestPaymentsMadeBeforeNoticesWereKeptAreNotListed(t *testing.T) {
	t.Parallel()
	tc := newBackupTestEnv(t)
	tc.login()
	tc.markPaidOn("2026-12-01", tc.unpaidExpense(tc.newCase("林宅"), "阿明", 1000, ""))
	tc.expectUntold("paid today", "阿明 1000")
	if _, err := tc.db.Exec(`DELETE FROM crew_pay_notices`); err != nil {
		t.Fatal(err)
	}
	tc.expectUntold("paid by the version before notices were kept")
}

func TestTwoCrewsSharingANameAreNeverPutTogether(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lin, wang := tc.newCase("林宅"), tc.newCase("王宅")
	tc.newContact(store.CrewContactInput{Name: "Ken", Aliases: []string{"阿肯"}})
	tc.claimOnNewLink(lin, "木作", "Ken", "Ken", 1000, "櫃子")
	tc.claimOnNewLink(wang, "水電", "阿肯", "阿肯", 2000, "配管")
	first, second := tc.unpaidExpense(lin, "Ken", 3000, ""), tc.unpaidExpense(wang, "阿肯", 4000, "")

	board := tc.payoutBoard()
	if len(board.Payees) != 1 || board.PendingClaims[0].Person != board.PendingClaims[1].Person || board.PendingClaims[0].PersonName != "Ken" {
		t.Fatalf("one crew with an alias = %+v", board)
	}
	var money store.ReceivablesOverview
	tc.do(http.MethodGet, "/api/receivables", nil, http.StatusOK, &money)
	if len(money.PendingClaims) != 2 || money.PendingClaims[1].Amount != 2000 || money.PendingClaims[1].PersonName != "Ken" {
		t.Fatalf("claims waiting on the money page = %+v", money.PendingClaims)
	}
	tc.newContact(store.CrewContactInput{Name: "KEN", Aliases: []string{"阿 肯"}})
	third := tc.unpaidExpense(wang, "Ken", 5000, "")
	board = tc.payoutBoard()
	if len(board.Payees) != 3 {
		t.Fatalf("two crews with one name = %+v", board)
	}
	board = tc.startPayouts(first, second, third)
	if len(board.Payouts) != 3 {
		t.Fatalf("payouts = %+v", board.Payouts)
	}
	for _, payout := range board.Payouts {
		tc.payoutAction(payout.ID, "paid", paidByTransfer, http.StatusOK)
	}
	tc.expectUntold("each on its own", "Ken 3000", "Ken 4000", "Ken 5000")
}

func TestClaimsOfUnlistedCrewsWithOneNameSplitByPhone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	for name, phone := range map[string]string{"林宅": "0911-111-111", "王宅": "0911 111 111", "陳宅": "0922-222-222"} {
		caseID := tc.newCase(name)
		tc.claimOnNewLink(caseID, "木作", "陳師傅", "陳師傅", 1000, "櫃子")
		var schedule []store.CrewAssignment
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &schedule)
		visit := schedule[0].CrewAssignmentInput
		visit.CrewPhone = phone
		tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", schedule[0].ID), visit, http.StatusOK, nil)
	}
	cases := map[string][]string{}
	for _, claim := range tc.payoutBoard().PendingClaims {
		cases[claim.Person] = append(cases[claim.Person], claim.CaseName)
	}
	if len(cases) != 2 {
		t.Fatalf("claims by person = %v", cases)
	}
	for _, names := range cases {
		if len(names) == 1 && names[0] != "陳宅" {
			t.Fatalf("claims by person = %v", cases)
		}
	}
}

func (tc *testClient) visitWithPhone(caseID int64, trade, crewName, phone string) {
	tc.t.Helper()
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: trade, CrewName: crewName, CrewPhone: phone, StartsOn: "2026-12-07", EndsOn: "2026-12-08"}, http.StatusCreated, nil)
}

func TestUnlistedCrewsOfOneNameAreNeverPaidInOneTransfer(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lin, wang, chen := tc.newCase("林宅"), tc.newCase("王宅"), tc.newCase("陳宅")
	first, second, third := tc.unpaidExpense(lin, "陳師傅", 12000, "2026-12-01"), tc.unpaidExpense(wang, "陳師傅", 9000, "2026-12-01"), tc.unpaidExpense(chen, "陳師傅", 500, "2026-12-01")

	board := tc.payoutBoard()
	if len(board.Payees) != 1 || !board.Payees[0].NameOnly || board.Payees[0].Namesakes {
		t.Fatalf("only the name is known = %+v", board.Payees)
	}
	if said := tc.expenseNow(first).SameDay; said == nil || said.Total != 21500 || !said.NameOnly {
		t.Fatalf("same day by name only = %+v", said)
	}
	if payout := tc.startPayouts(first, second).Payouts[0]; !payout.NameOnly {
		t.Fatalf("transfer by name only = %+v", payout)
	}

	tc.visitWithPhone(lin, "水電", "陳師傅", "0911-111-111")
	tc.visitWithPhone(chen, "水電", "陳師傅", "+886 911 111 111")
	tc.visitWithPhone(wang, "水電", "陳師傅", "0922-222-222")
	board = tc.payoutBoard()
	if len(board.Payees) != 2 || !board.Payees[0].Namesakes || board.Payees[0].NameOnly || len(board.Payees[0].Items)+len(board.Payees[1].Items) != 3 {
		t.Fatalf("two phones = %+v", board.Payees)
	}
	if said := tc.expenseNow(first).SameDay; said != nil {
		t.Fatalf("same day of two people = %+v", said)
	}
	waiting := board.Payouts[0]
	if !waiting.Changed || len(waiting.Items) != 1 {
		t.Fatalf("the transfer started before the phones were known = %+v", waiting)
	}
	tc.payoutAction(waiting.ID, "paid", paidByTransfer, http.StatusConflict)
	if payout := tc.payoutAction(waiting.ID, "refresh", nil, http.StatusOK).Payouts[0]; payout.Changed || payout.Total != 12000 {
		t.Fatalf("refreshed = %+v", payout)
	}
	board = tc.startPayouts(first, second, third)
	totals := []int64{}
	for _, payout := range board.Payouts {
		totals = append(totals, payout.Total)
		tc.payoutAction(payout.ID, "paid", paidByTransfer, http.StatusOK)
	}
	if !slices.Equal(totals, []int64{12500, 9000}) {
		t.Fatalf("transfers = %v", totals)
	}
	tc.expectUntold("two people", "陳師傅 12500", "陳師傅 9000")
}

func TestPayoutListMarksArchivedCases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lin, wang := tc.newCase("林宅"), tc.newCase("王宅")
	done := tc.unpaidExpense(lin, "阿明", 1000, "")
	tc.unpaidExpense(wang, "阿明", 2000, "")
	tc.claimOnNewLink(lin, "木作", "阿華", "阿華", 9999, "櫃子")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", lin), nil, http.StatusOK, nil)
	board := tc.payoutBoard()
	if items := board.Payees[0].Items; len(items) != 2 || !items[0].CaseArchived || items[1].CaseArchived {
		t.Fatalf("items = %+v", items)
	}
	if !board.PendingClaims[0].CaseArchived {
		t.Fatalf("claims = %+v", board.PendingClaims)
	}
	if !tc.startPayouts(done).Payouts[0].Items[0].CaseArchived {
		t.Fatal("the transfer does not say the case is archived")
	}
}

func TestPaymentsOfTheSampleCaseAreNotListed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.markPaidOn("2026-12-01", tc.unpaidExpense(tc.createSample(), "阿明", 1000, ""))
	tc.expectUntold("paid in the sample case")
}
