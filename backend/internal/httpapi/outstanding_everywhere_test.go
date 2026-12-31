package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) wantSameOutstanding(when string, cases []int64, archived, active, activeOverdue int64) {
	tc.t.Helper()
	want, wantOverdue := active+archived, activeOverdue
	if activeOverdue > 0 {
		wantOverdue += archived
	}
	overview := tc.receivables()
	if overview.Outstanding != want || overview.Overdue != wantOverdue {
		tc.t.Errorf("%s: money page = %d, overdue %d, want %d and %d", when, overview.Outstanding, overview.Overdue, want, wantOverdue)
	}
	var rows, lateRows, archivedRows, toConfirm int64
	lateToChase := map[int64]int{}
	for _, r := range overview.Receivables {
		rows += r.Amount
		if r.CaseArchived {
			archivedRows += r.Amount
		}
		if r.TransferReported {
			toConfirm += r.Amount
		}
		if r.DaysOverdue > 0 {
			lateRows += r.Amount
			if !r.TransferReported {
				lateToChase[r.CaseID]++
			}
		}
	}
	if rows != want || lateRows != wantOverdue || archivedRows != archived {
		tc.t.Errorf("%s: rows add up to %d, late %d, archived %d", when, rows, lateRows, archivedRows)
	}

	var report store.MonthlyReport
	tc.do(http.MethodGet, "/api/reports/monthly?month=2026-12", nil, http.StatusOK, &report)
	if report.Outstanding != want || report.Overdue != wantOverdue {
		tc.t.Errorf("%s: monthly report = %d, overdue %d", when, report.Outstanding, report.Overdue)
	}
	var yearEnd store.YearEndCheck
	tc.do(http.MethodGet, "/api/reports/year-end?year=2026", nil, http.StatusOK, &yearEnd)
	if yearEnd.UnpaidRequests.Amount != want {
		tc.t.Errorf("%s: year-end check = %d", when, yearEnd.UnpaidRequests.Amount)
	}
	var cashFlow store.CashFlow
	tc.do(http.MethodGet, "/api/cash-flow?days=60", nil, http.StatusOK, &cashFlow)
	var expected int64
	for _, week := range cashFlow.Weeks {
		for _, move := range week.Items {
			if move.Kind == store.CashFlowReceivable {
				expected += move.Amount
			}
		}
	}
	var leftOut int64
	for _, item := range cashFlow.NotIncluded {
		if item.Reason == store.NotIncludedArchived {
			leftOut += item.Amount
		}
	}
	if expected != active || leftOut != archived {
		tc.t.Errorf("%s: cash flow = %d, archived left out = %d", when, expected, leftOut)
	}

	summaries := tc.listedCases()
	var onCasePages, waitingOnClient int64
	for _, id := range cases {
		for _, m := range tc.milestones(id) {
			if m.Status == domain.PaymentRequested || m.Status == domain.PaymentPartial || m.Status == domain.PaymentOverdue {
				onCasePages += m.Amount - m.PaidAmount
			}
		}
		for _, todo := range tc.designerTodos(id) {
			if todo.Kind == "payment" || todo.Kind == "design_fee" || todo.Kind == "advance" {
				waitingOnClient += todo.Amount
			}
		}
		if summaries[id].PaymentOverdueCount != lateToChase[id] {
			tc.t.Errorf("%s: home counts %d late in case %d, want %d", when, summaries[id].PaymentOverdueCount, id, lateToChase[id])
		}
	}
	if onCasePages != active || waitingOnClient+toConfirm != active {
		tc.t.Errorf("%s: case pages = %d, waiting on client = %d, transfers to confirm = %d", when, onCasePages, waitingOnClient, toConfirm)
	}
}

func TestAskedButUnpaidIsOneNumberEverywhere(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	first := tc.caseWithConfirmedQuote(1000000)
	late := tc.setMilestones(first, 300000, 400000, 300000)
	tc.requestPayment(late[0].ID)
	tc.recordPayment(late[0].ID, 100000, "2026-12-01", "")
	reported := tc.requestPayment(late[1].ID)
	tc.approvedChangeOrder(first, "加做鞋櫃", 1000, 50000)
	refunded := tc.overpaidCase()
	tc.recordRefund(refunded, store.ClientRefundInput{RefundedOn: "2026-12-01", Amount: 10000, Method: store.PaymentMethodTransfer}, http.StatusCreated)
	archived := tc.caseWithConfirmedQuote(500000)
	tc.requestPayment(tc.setMilestones(archived, 500000)[0].ID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", archived), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, "/api/sample-case", nil, http.StatusOK, nil)
	cases := []int64{first, refunded}
	tc.wantSameOutstanding("just asked", cases, 500000, 600000, 0)

	*tc.clock = time.Date(2026, 12, 12, 2, 0, 0, 0, time.UTC)
	tc.login()
	soon := tc.caseWithConfirmedQuote(200000)
	dated := tc.setMilestones(soon, 120000, 80000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", dated[0].ID), store.PaymentDueInput{DueOn: "2026-12-20"}, http.StatusOK, nil)
	undated := tc.requestPayment(dated[1].ID)
	cases = append(cases, soon)
	tc.anonymous().do(http.MethodPost, "/api/share/"+reported.ShareToken+"/transfer", map[string]any{"amount": 150000, "transferredOn": "2026-12-12"}, http.StatusCreated, nil)
	tc.wantSameOutstanding("one late, one reported", cases, 500000, 800000, 600000)

	tc.anonymous().do(http.MethodGet, "/api/share/"+undated.ShareToken, nil, http.StatusOK, nil)
	overview := tc.receivables()
	agreed, open := receivableOf(t, overview, dated[0].ID), receivableOf(t, overview, dated[1].ID)
	if agreed.DueOn != "2026-12-20" || agreed.LastOpenedAt != nil || open.DueOn != "2026-12-19" {
		t.Errorf("dated = %+v, undated = %+v", agreed, open)
	}
	var unbilled int64
	for _, c := range overview.UnbilledCases {
		unbilled += c.Amount
	}
	if len(overview.UnbilledCases) != 1 || overview.UnbilledCases[0].CaseID != first || unbilled != overview.Unbilled {
		t.Errorf("unbilled = %d from %+v", overview.Unbilled, overview.UnbilledCases)
	}

	paid := tc.recordPayment(late[0].ID, 200000, "2026-12-12", "")
	tc.wantSameOutstanding("the late one is settled", cases, 500000, 600000, 400000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payment-records/%d/delete", paid.Payments[len(paid.Payments)-1].ID), store.PaymentRecordDeleteInput{}, http.StatusOK, nil)
	tc.wantSameOutstanding("the payment is undone", cases, 500000, 800000, 600000)
}
