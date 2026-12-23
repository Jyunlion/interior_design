package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestPaymentLinkShowsDueDateUntilPaid(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "付款期限"}, http.StatusCreated, &c)
	var fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", c.ID), map[string]any{"name": "丈量費", "amount": 3000}, http.StatusCreated, &fee)
	if fee.DueOn != "" {
		t.Fatalf("pending fee has due date: %+v", fee)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", fee.ID), nil, http.StatusOK, &fee)
	if fee.DueOn != "2026-12-08" {
		t.Fatalf("designer due on = %q", fee.DueOn)
	}
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+fee.ShareToken, nil, http.StatusOK, &view)
	if view.Payment == nil || view.Payment.DueOn != "2026-12-08" {
		t.Fatalf("share payment: %+v", view.Payment)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", fee.ID), store.PaymentInput{PaidAmount: 3000, PaidOn: "2026-12-02"}, http.StatusOK, nil)
	var paidView shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+fee.ShareToken, nil, http.StatusOK, &paidView)
	if paidView.Payment.DueOn != "" {
		t.Fatalf("paid payment still has due date: %+v", paidView.Payment)
	}
}

func (tc *testClient) setPaymentDue(id int64, dueOn string, status int) store.PaymentMilestone {
	tc.t.Helper()
	var milestone store.PaymentMilestone
	tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/due-on", id), store.PaymentDueInput{DueOn: dueOn}, status, &milestone)
	return milestone
}

func (tc *testClient) sharedView(token string) shareView {
	tc.t.Helper()
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	return view
}

func TestRequestCanCarryItsOwnDueDate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	ms := tc.setMilestones(caseID, 60000, 40000)
	path := fmt.Sprintf("/api/payments/%d/request", ms[0].ID)
	for _, dueOn := range []string{"2026-11-30", "2027-12-02", "12/20"} {
		tc.do(http.MethodPost, path, store.PaymentDueInput{DueOn: dueOn}, http.StatusBadRequest, nil)
	}
	if status := tc.milestones(caseID)[0].Status; status != domain.PaymentPending {
		t.Fatalf("a refused due date still requested the payment: %s", status)
	}
	var requested store.PaymentMilestone
	tc.do(http.MethodPost, path, store.PaymentDueInput{DueOn: "2026-12-20"}, http.StatusOK, &requested)
	if requested.DueOn != "2026-12-20" || requested.DueChangedFrom != "" {
		t.Fatalf("requested due %q changed from %q", requested.DueOn, requested.DueChangedFrom)
	}
	tc.setPaymentDue(ms[1].ID, "2026-12-20", http.StatusConflict)
	var second store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", ms[1].ID), store.PaymentDueInput{}, http.StatusOK, &second)
	if second.DueOn != "2026-12-08" {
		t.Fatalf("default due = %q", second.DueOn)
	}
}

func TestChangedDueDateIsFollowedEverywhereAndShownToTheClient(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(50000)
	ms := tc.setMilestones(caseID, 50000)
	requested := tc.requestPayment(ms[0].ID)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	feed := tc.calendarFeedToken(http.MethodPost)

	*tc.clock = time.Date(2026, 12, 10, 3, 0, 0, 0, time.UTC)
	tc.login()
	if summary := tc.caseSummary(caseID); summary.PaymentOverdueDays != 2 || summary.OverduePaymentsCount != 1 {
		t.Fatalf("before the change: %+v", summary)
	}
	tc.setPaymentDue(ms[0].ID, "2026-12-09", http.StatusBadRequest)
	tc.setPaymentDue(ms[0].ID, "2026-12-15", http.StatusOK)
	changed := tc.setPaymentDue(ms[0].ID, "2026-12-22", http.StatusOK)
	if changed.Status != domain.PaymentRequested || changed.DueOn != "2026-12-22" || changed.DueChangedFrom != "2026-12-08" {
		t.Fatalf("changed milestone: %+v", changed)
	}

	checks := []struct {
		now     time.Time
		overdue bool
		days    int
	}{
		{time.Date(2026, 12, 22, 15, 59, 0, 0, time.UTC), false, 0},
		{time.Date(2026, 12, 22, 16, 0, 0, 0, time.UTC), true, 1},
	}
	for _, check := range checks {
		*tc.clock = check.now
		tc.login()
		wantStatus, wantTotal, wantCount := domain.PaymentRequested, int64(0), 0
		if check.overdue {
			wantStatus, wantTotal, wantCount = domain.PaymentOverdue, 50000, 1
		}
		overview := tc.receivables()
		listed := receivableOf(t, overview, ms[0].ID)
		if listed.Status != wantStatus || listed.DueOn != "2026-12-22" || listed.DaysOverdue != check.days || overview.Overdue != wantTotal {
			t.Fatalf("receivable at %s: %+v overdue total %d", check.now, listed, overview.Overdue)
		}
		summary := tc.caseSummary(caseID)
		if summary.OverduePaymentsCount != wantCount || summary.PaymentOverdueCount != wantCount || summary.PaymentOverdueDays != check.days {
			t.Fatalf("summary at %s: %+v", check.now, summary)
		}
		if item := cashFlowReceivable(t, tc.cashFlow("", http.StatusOK), ms[0].Label); item.OriginalOn != "2026-12-22" || item.Overdue != check.overdue {
			t.Fatalf("cash flow at %s: %+v", check.now, item)
		}
		view := tc.sharedView(requested.ShareToken)
		if view.Payment.DueOn != "2026-12-22" || view.Payment.DueChangedFrom != "2026-12-08" || view.Payment.Status != wantStatus {
			t.Fatalf("client payment at %s: %+v", check.now, view.Payment)
		}
		board := tc.sharedView(progress.Token).Progress
		if line := board.Money.Construction.Lines[0]; line.DueOn != "2026-12-22" || line.DueChangedFrom != "2026-12-08" || line.Status != wantStatus {
			t.Fatalf("client progress at %s: %+v", check.now, line)
		}
		for _, todo := range board.Todos {
			if todo.Kind == todoPayment && (todo.DueOn != "2026-12-22" || todo.Overdue != check.overdue) {
				t.Fatalf("client todo at %s: %+v", check.now, todo)
			}
		}
	}
	if report := tc.monthlyReport("2026-12"); report.Overdue != 50000 {
		t.Fatalf("monthly report overdue = %d", report.Overdue)
	}
	_, calendar := tc.getCalendar(calendarPath(feed), "203.0.113.9", http.StatusOK)
	calendar = strings.ReplaceAll(calendar, "\r\n ", "")
	if !strings.Contains(calendar, "DTSTART;VALUE=DATE:20261222\r\nDTEND;VALUE=DATE:20261223\r\nSUMMARY:請款到期") || !strings.Contains(calendar, "付款期限 2026-12-22") {
		t.Fatalf("calendar feed ignores the changed due date:\n%s", calendar)
	}

	tc.recordPayment(ms[0].ID, 20000, "2026-12-22", "")
	partly := tc.setPaymentDue(ms[0].ID, "2026-12-31", http.StatusOK)
	if partly.Status != domain.PaymentPartial || partly.DueOn != "2026-12-31" {
		t.Fatalf("partly paid: %+v", partly)
	}
	paid := tc.recordPayment(ms[0].ID, 30000, "2026-12-22", "")
	if paid.DueOn != "" || paid.DueChangedFrom != "" {
		t.Fatalf("a paid milestone keeps a due date: %+v", paid)
	}
	tc.setPaymentDue(ms[0].ID, "2026-12-31", http.StatusConflict)
}

func TestDueDateNoticeClearsWhenRestoredOrWithdrawn(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(50000)
	ms := tc.setMilestones(caseID, 50000)
	tc.requestPayment(ms[0].ID)
	tc.setPaymentDue(ms[0].ID, "2026-12-22", http.StatusOK)
	if restored := tc.setPaymentDue(ms[0].ID, "2026-12-08", http.StatusOK); restored.DueChangedFrom != "" || restored.DueOn != "2026-12-08" {
		t.Fatalf("restored: %+v", restored)
	}
	tc.setPaymentDue(ms[0].ID, "2026-12-22", http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/withdraw", ms[0].ID), nil, http.StatusOK, nil)
	if again := tc.requestPayment(ms[0].ID); again.DueOn != "2026-12-08" || again.DueChangedFrom != "" {
		t.Fatalf("requested again: %+v", again)
	}
}
