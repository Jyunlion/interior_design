package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCaseListSummaryMatchesDetail(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.approvedChangeOrder(caseID, "加做書櫃", 1000, 12000)
	milestones := tc.setMilestones(caseID, 60000, 52000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestones[0].ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[1].ID), store.PaymentInput{PaidAmount: 52000, PaidOn: "2026-12-01"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", caseID), store.PunchItemInput{Description: "門關不緊"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", caseID), store.SelectionInput{Item: "地磚", Spec: "霧面灰"}, http.StatusCreated, nil)
	var pending store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": "取消吊櫃", "items": []map[string]any{item("木作", "吊櫃", "式", -1000, 8000)},
	}, http.StatusCreated, &pending)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", pending.ID), nil, http.StatusOK, nil)

	*tc.clock = tc.clock.Add(8 * 24 * time.Hour)
	tc.login()

	var detail store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &detail)
	want := store.CaseSummary{
		ConfirmedQuoteTotal:  100000,
		ApprovedChangeTotal:  12000,
		PendingChangeTotal:   -8000,
		ContractTotal:        112000,
		ChangeOrderPercent:   4,
		PaidTotal:            52000,
		OverduePaymentsCount: 1,
		SignedDocumentsCount: 2,
		OpenPunchItems:       1,
		PendingSelections:    1,
		ChangeWaitingDays:    new(8),
		ClientTodos:          2,
		OverdueClientTodos:   1,
		PaymentOverdueDays:   1,
		PaymentOverdueCount:  1,
	}
	if !reflect.DeepEqual(detail.Summary, want) {
		t.Fatalf("detail summary = %+v, want %+v", detail.Summary, want)
	}
	var list []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &list)
	if len(list) != 1 || !reflect.DeepEqual(list[0].Summary, want) {
		t.Fatalf("list summary = %+v", list)
	}
}

func TestCaseSummaryStaysWithinQueryBudgetAsTheCaseGrows(t *testing.T) {
	t.Parallel()
	const budget = 30
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID, _ := tc.caseWithEveryPaymentKind()
	queries := func() int64 {
		before := counter.count.Load()
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, nil)
		return counter.count.Load() - before
	}
	grow := func(round string) {
		crew := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電" + round, CrewName: round + "師傅", StartsOn: "2026-11-30", EndsOn: "2026-12-03", DayRate: agreedPay(2500)})
		tc.setLaborDay(crew, "2026-12-01", 2)
		tc.assignmentLink(crew)
		tc.sentChangeOrder(caseID, round+"追加插座", 1)
		tc.addSelection(caseID, store.SelectionInput{Item: round + "地磚", Spec: "霧面灰"})
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", caseID), store.PunchItemInput{Description: round + "門關不緊"}, http.StatusCreated, nil)
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", caseID), store.TodoInput{Title: round + "挑燈具", ForClient: true}, http.StatusCreated, nil)
		tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-21", Payee: round + "電子", Amount: 1000, Paid: true, Reimbursable: true})
		tc.sentProposal(caseID, proposalInput(proposalOption(round, tc.uploadPhoto(caseID).ID)))
	}
	grow("甲")
	few := queries()
	grow("乙")
	grow("丙")
	many := queries()
	t.Logf("GET /api/cases/{id}: %d queries", many)
	if many != few || many > budget {
		t.Fatalf("GET /api/cases/{id} ran %d queries with one of each record and %d with three, budget %d", few, many, budget)
	}
}
