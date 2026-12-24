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

func (tc *testClient) remindPayment(id int64, wantStatus int) store.PaymentMilestone {
	tc.t.Helper()
	var milestone store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/reminded", id), nil, wantStatus, &milestone)
	return milestone
}

func receivableOf(t *testing.T, overview store.ReceivablesOverview, milestoneID int64) store.Receivable {
	t.Helper()
	for _, r := range overview.Receivables {
		if r.MilestoneID == milestoneID {
			return r
		}
	}
	t.Fatalf("milestone %d not in receivables %+v", milestoneID, overview.Receivables)
	return store.Receivable{}
}

func TestOverdueReceivableShowsDaysOverdueAndRecordsReminders(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), map[string]any{"name": "追加減測試", "clientName": "王太太"}, http.StatusOK, nil)
	milestones := tc.setMilestones(caseID, 60000, 40000)
	requested := tc.requestPayment(milestones[0].ID)
	tc.recordPayment(milestones[0].ID, 20000, "2026-12-02", "")
	tc.remindPayment(milestones[1].ID, http.StatusConflict)

	*tc.clock = time.Date(2026, 12, 8, 15, 0, 0, 0, time.UTC)
	tc.login()
	notYet := receivableOf(t, tc.receivables(), milestones[0].ID)
	if notYet.DaysOverdue != 0 || notYet.DueOn != "2026-12-08" {
		t.Fatalf("on the due date: days=%d due=%s", notYet.DaysOverdue, notYet.DueOn)
	}
	if summary := tc.caseSummary(caseID); summary.PaymentOverdueDays != 0 || summary.PaymentOverdueCount != 0 {
		t.Fatalf("summary on the due date = %+v", summary)
	}

	*tc.clock = time.Date(2026, 12, 11, 3, 0, 0, 0, time.UTC)
	tc.login()
	overdue := receivableOf(t, tc.receivables(), milestones[0].ID)
	if overdue.DaysOverdue != 3 || overdue.Amount != 40000 || overdue.PaidAmount != 20000 || overdue.ClientName != "王太太" ||
		overdue.ShareToken != requested.ShareToken || overdue.ShareToken == "" || overdue.LastRemindedAt != nil || overdue.RemindCount != 0 || overdue.TransferReported {
		t.Fatalf("overdue receivable = %+v", overdue)
	}
	if summary := tc.caseSummary(caseID); summary.PaymentOverdueDays != 3 || summary.PaymentOverdueCount != 1 || summary.OverdueTransferReported != 0 {
		t.Fatalf("summary overdue days/count/reported = %d/%d/%d", summary.PaymentOverdueDays, summary.PaymentOverdueCount, summary.OverdueTransferReported)
	}

	first := tc.remindPayment(milestones[0].ID, http.StatusOK)
	if first.RemindCount != 1 || first.LastRemindedAt == nil || !first.LastRemindedAt.Equal(*tc.clock) {
		t.Fatalf("first reminder = %d %v", first.RemindCount, first.LastRemindedAt)
	}
	*tc.clock = tc.clock.Add(48 * time.Hour)
	second := tc.remindPayment(milestones[0].ID, http.StatusOK)
	if second.RemindCount != 2 || !second.LastRemindedAt.Equal(*tc.clock) {
		t.Fatalf("second reminder = %d %v", second.RemindCount, second.LastRemindedAt)
	}
	if listed := receivableOf(t, tc.receivables(), milestones[0].ID); listed.RemindCount != 2 || listed.LastRemindedAt == nil || listed.DaysOverdue != 5 {
		t.Fatalf("receivable after reminders = %+v", listed)
	}
	if tab := tc.milestones(caseID)[0]; tab.RemindCount != 2 || tab.LastRemindedAt == nil {
		t.Fatalf("payments tab milestone = %d %v", tab.RemindCount, tab.LastRemindedAt)
	}
	if exported := tc.rawGet(fmt.Sprintf("/api/cases/%d/export", caseID)); !strings.Contains(exported, `"remindCount":2`) || !strings.Contains(exported, `"lastRemindedAt"`) {
		t.Fatal("case export lacks reminder fields")
	}

	paymentView := tc.anonymous().rawGet("/api/share/" + requested.ShareToken)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	progressView := tc.anonymous().rawGet("/api/share/" + progress.Token)
	for name, body := range map[string]string{"payment": paymentView, "progress": progressView} {
		for _, leaked := range []string{"lastRemindedAt", "remindCount", "paymentOverdueDays", "paymentOverdueCount"} {
			if strings.Contains(body, leaked) {
				t.Fatalf("%s share view leaks %s", name, leaked)
			}
		}
	}

	tc.remindPayment(999999, http.StatusNotFound)
	tc.anonymous().remindPayment(milestones[0].ID, http.StatusUnauthorized)
	tc.recordPayment(milestones[0].ID, 40000, "2026-12-13", "")
	tc.remindPayment(milestones[0].ID, http.StatusConflict)
}

func TestWithdrawingRequestClearsReminders(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	caseID := tc.caseWithConfirmedQuote(50000)
	milestone := tc.setMilestones(caseID, 50000)[0]
	tc.requestPayment(milestone.ID)
	tc.remindPayment(milestone.ID, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/withdraw", milestone.ID), nil, http.StatusOK, nil)
	if again := tc.requestPayment(milestone.ID); again.RemindCount != 0 || again.LastRemindedAt != nil {
		t.Fatalf("re-requested milestone keeps reminders: %d %v", again.RemindCount, again.LastRemindedAt)
	}
}

func TestOverdueWithPendingTransferReportIsNotCountedAsOverdue(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	caseID := tc.caseWithConfirmedQuote(50000)
	milestone := tc.setMilestones(caseID, 50000)[0]
	requested := tc.requestPayment(milestone.ID)
	*tc.clock = time.Date(2026, 12, 12, 2, 0, 0, 0, time.UTC)
	tc.login()
	tc.anonymous().do(http.MethodPost, "/api/share/"+requested.ShareToken+"/transfer",
		transferInput(50000, tc.clock.In(domain.Taipei).Format(time.DateOnly), "54321"), http.StatusCreated, nil)

	if listed := receivableOf(t, tc.receivables(), milestone.ID); !listed.TransferReported || listed.ReportedAmount != 50000 || listed.DaysOverdue != 4 {
		t.Fatalf("reported receivable = %+v", listed)
	}
	if summary := tc.caseSummary(caseID); summary.PaymentOverdueDays != 0 || summary.PaymentOverdueCount != 0 || summary.OverdueTransferReported != 1 {
		t.Fatalf("summary overdue days/count/reported = %d/%d/%d", summary.PaymentOverdueDays, summary.PaymentOverdueCount, summary.OverdueTransferReported)
	}
}
