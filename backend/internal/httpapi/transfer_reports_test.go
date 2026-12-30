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

func (tc *testClient) requestedMilestoneFor(clientName string, amounts ...int64) (int64, []store.PaymentMilestone) {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "匯款宅", "clientName": clientName}, http.StatusCreated, &c)
	var total int64
	for _, amount := range amounts {
		total += amount
	}
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("水電", "全室配線", "式", 1000, total)}}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": clientName}, http.StatusOK, nil)
	milestones := tc.setMilestones(c.ID, amounts...)
	milestones[0] = tc.requestPayment(milestones[0].ID)
	return c.ID, milestones
}

func transferInput(amount int64, on, last5 string) store.TransferReportInput {
	return store.TransferReportInput{Amount: amount, TransferredOn: on, AccountLast5: last5, Note: "國泰轉帳"}
}

func TestClientReportsTransferAndDesignerRecordsIt(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	caseID, milestones := tc.requestedMilestoneFor("陳先生", 30000, 20000)
	milestone := milestones[0]
	client := tc.anonymous()
	transferPath := "/api/share/" + milestone.ShareToken + "/transfer"

	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	var view shareView
	client.do(http.MethodPost, transferPath, transferInput(30000, "2026-12-10", "12345"), http.StatusCreated, &view)
	if view.Payment == nil || len(view.Payment.TransferReports) != 1 {
		t.Fatalf("payment view after report = %+v", view.Payment)
	}
	report := view.Payment.TransferReports[0]
	if report.Amount != 30000 || report.TransferredOn != "2026-12-10" || report.AccountLast5 != "12345" || report.ReportedBy != "陳先生" || report.Note != "國泰轉帳" {
		t.Fatalf("report = %+v", report)
	}

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	var progressView shareView
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &progressView)
	if len(progressView.Progress.Todos) != 0 {
		t.Fatalf("fully reported milestone still a client todo: %+v", progressView.Progress.Todos)
	}
	if todos := tc.designerTodos(caseID); len(todos) != 0 {
		t.Fatalf("fully reported milestone still waits on client: %+v", todos)
	}
	if summary := tc.caseSummary(caseID); summary.ClientTodos != 0 {
		t.Fatalf("summary client todos = %d", summary.ClientTodos)
	}
	if line := progressView.Progress.Money.Construction.Lines[0]; !line.TransferReported {
		t.Fatalf("money line = %+v", line)
	}
	if other := progressView.Progress.Payments[1]; len(other.TransferReports) != 0 {
		t.Fatalf("other milestone shows reports: %+v", other.TransferReports)
	}

	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) == 0 || activity[0].Kind != store.ActivityTransferReported || activity[0].By != "陳先生" ||
		activity[0].Title != "工程款（第 1 期） NT$ 30,000（末五碼 12345）" || activity[0].Detail != "國泰轉帳" {
		t.Fatalf("activity = %+v", activity)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/withdraw", milestone.ID), nil, http.StatusConflict, nil)

	var recorded store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/record", report.ID),
		store.PaymentInput{PaidAmount: 30000, PaidOn: "2026-12-10", ReceiptNo: "R-1", AccountLast5: "12345"}, http.StatusOK, &recorded)
	if recorded.Status != domain.PaymentPaid || len(recorded.TransferReports) != 0 || len(recorded.Payments) != 1 ||
		recorded.Payments[0].AccountLast5 != "12345" || recorded.Payments[0].Method != store.PaymentMethodTransfer || recorded.Payments[0].ReceiptNo != "R-1" {
		t.Fatalf("recorded = %+v", recorded)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/record", report.ID),
		store.PaymentInput{PaidAmount: 30000, PaidOn: "2026-12-10"}, http.StatusConflict, nil)
	client.do(http.MethodPost, transferPath, transferInput(1, "2026-12-10", ""), http.StatusConflict, nil)
}

func TestTransferReportValidationAndLimits(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	_, milestones := tc.requestedMilestoneFor("林小姐", 30000, 20000)
	client := tc.anonymous()
	transferPath := "/api/share/" + milestones[0].ShareToken + "/transfer"

	for name, input := range map[string]store.TransferReportInput{
		"over due":       transferInput(30001, "2026-12-10", ""),
		"zero":           transferInput(0, "2026-12-10", ""),
		"future date":    transferInput(1000, "2026-12-11", ""),
		"bad date":       transferInput(1000, "12/10", ""),
		"short last5":    transferInput(1000, "2026-12-10", "1234"),
		"letters last5":  transferInput(1000, "2026-12-10", "12a45"),
		"very old date":  transferInput(1000, "2025-11-01", ""),
		"long note text": {Amount: 1000, TransferredOn: "2026-12-10", Note: strings.Repeat("字", 201)},
	} {
		t.Run(name, func(t *testing.T) {
			client.do(http.MethodPost, transferPath, input, http.StatusBadRequest, nil)
		})
	}

	client.do(http.MethodPost, "/api/share/"+milestones[0].ShareToken+"/transfer", map[string]any{"amount": 1000, "transferredOn": "2026-12-10", "extra": 1}, http.StatusBadRequest, nil)

	for range store.MaxPendingTransferReports {
		client.do(http.MethodPost, transferPath, transferInput(10000, "2026-12-09", ""), http.StatusCreated, nil)
	}
	client.do(http.MethodPost, transferPath, transferInput(10000, "2026-12-09", ""), http.StatusConflict, nil)

	var view shareView
	client.do(http.MethodGet, "/api/share/"+milestones[0].ShareToken, nil, http.StatusOK, &view)
	dismissed := view.Payment.TransferReports[0]
	var after store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/dismiss", dismissed.ID), nil, http.StatusOK, &after)
	if len(after.TransferReports) != store.MaxPendingTransferReports-1 || after.Status == domain.PaymentPaid {
		t.Fatalf("after dismiss = %+v", after)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/dismiss", dismissed.ID), nil, http.StatusConflict, nil)
	client.do(http.MethodPost, transferPath, transferInput(10000, "2026-12-09", ""), http.StatusCreated, nil)
	client.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/dismiss", dismissed.ID), nil, http.StatusUnauthorized, nil)
}

func TestTransferReportOnlyOnPaymentLinks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("進度宅")
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	tc.anonymous().do(http.MethodPost, "/api/share/"+progress.Token+"/transfer", transferInput(1000, tc.clock.Format(time.DateOnly), ""), http.StatusBadRequest, nil)
}

func TestPartialRecordKeepsOtherReportsUntilClosed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	_, milestones := tc.requestedMilestoneFor("王小姐", 30000)
	client := tc.anonymous()
	transferPath := "/api/share/" + milestones[0].ShareToken + "/transfer"
	var view shareView
	client.do(http.MethodPost, transferPath, transferInput(10000, "2026-12-09", ""), http.StatusCreated, nil)
	client.do(http.MethodPost, transferPath, transferInput(20000, "2026-12-10", "54321"), http.StatusCreated, &view)
	first, second := view.Payment.TransferReports[0], view.Payment.TransferReports[1]

	var partial store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/record", first.ID), store.PaymentInput{PaidAmount: 10000, PaidOn: "2026-12-09"}, http.StatusOK, &partial)
	if partial.Status != domain.PaymentPartial || len(partial.TransferReports) != 1 || partial.TransferReports[0].ID != second.ID {
		t.Fatalf("partial = %+v", partial)
	}
	client.do(http.MethodPost, transferPath, transferInput(20001, "2026-12-10", ""), http.StatusBadRequest, nil)

	closed := tc.recordPayment(milestones[0].ID, 20000, "2026-12-10", "")
	if closed.Status != domain.PaymentPaid || len(closed.TransferReports) != 0 {
		t.Fatalf("closed = %+v", closed)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/dismiss", second.ID), nil, http.StatusConflict, nil)
}

func TestRecordingAPaymentDirectlyHandlesPendingReports(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	_, milestones := tc.requestedMilestoneFor("張先生", 30000)
	var view shareView
	tc.anonymous().do(http.MethodPost, "/api/share/"+milestones[0].ShareToken+"/transfer", transferInput(10000, "2026-12-09", ""), http.StatusCreated, &view)
	report := view.Payment.TransferReports[0]

	partial := tc.recordPayment(milestones[0].ID, 10000, "2026-12-09", "")
	if partial.Status != domain.PaymentPartial || len(partial.TransferReports) != 0 {
		t.Fatalf("partial = %+v", partial)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/record", report.ID), store.PaymentInput{PaidAmount: 10000, PaidOn: "2026-12-09"}, http.StatusConflict, nil)
}

func TestPartialTransferReportIsTheDesignersTurn(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	caseID, milestones := tc.requestedMilestoneFor("陳先生", 30000, 20000)
	client := tc.anonymous()

	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	client.do(http.MethodPost, "/api/share/"+milestones[0].ShareToken+"/transfer", transferInput(10000, "2026-12-10", ""), http.StatusCreated, nil)
	client.do(http.MethodPost, "/api/share/"+milestones[0].ShareToken+"/transfer", transferInput(5000, "2026-12-10", ""), http.StatusCreated, nil)

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	var view shareView
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	todo := view.Progress.Todos[0]
	if !todo.TransferReported || todo.ReportedAmount != 15000 || todo.Amount != 30000 || !todo.Overdue {
		t.Fatalf("payment todo = %+v", todo)
	}
	if line := view.Progress.Money.Construction.Lines[0]; !line.TransferReported || line.ReportedAmount != 15000 {
		t.Fatalf("money line = %+v", line)
	}
	waiting := func() []designerClientTodo {
		var todos []designerClientTodo
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
		return todos
	}
	summary := tc.caseSummary(caseID)
	if todos := waiting(); len(todos) != 0 || summary.ClientTodos != 0 || summary.OverdueClientTodos != 0 || summary.PendingTransferReports != 1 {
		t.Fatalf("still waits for the client: %+v, summary = %+v", todos, summary)
	}

	for _, report := range tc.milestones(caseID)[0].TransferReports {
		tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/dismiss", report.ID), nil, http.StatusOK, nil)
	}
	summary = tc.caseSummary(caseID)
	if todos := waiting(); len(todos) != 1 || summary.ClientTodos != 1 || summary.OverdueClientTodos != 1 {
		t.Fatalf("after the designer answered: %+v, summary = %+v", todos, summary)
	}
}

func TestDismissedReportNoticeOnClientPaymentLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	_, milestones := tc.requestedMilestoneFor("周小姐", 30000)
	client := tc.anonymous()
	sharePath := "/api/share/" + milestones[0].ShareToken
	var view shareView
	client.do(http.MethodPost, sharePath+"/transfer", transferInput(30000, "2026-12-01", ""), http.StatusCreated, &view)
	report := view.Payment.TransferReports[0]

	*tc.clock = time.Date(2026, 12, 2, 2, 0, 0, 0, time.UTC)
	dismissPath := fmt.Sprintf("/api/transfer-reports/%d/dismiss", report.ID)
	tc.do(http.MethodPost, dismissPath, store.TransferReportDismissInput{Reason: strings.Repeat("字", 101)}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, dismissPath, map[string]any{"reason": "x", "extra": 1}, http.StatusBadRequest, nil)
	var dismissed store.PaymentMilestone
	tc.do(http.MethodPost, dismissPath, store.TransferReportDismissInput{Reason: "  尚未收到這筆款項 "}, http.StatusOK, &dismissed)
	notice := dismissed.DismissedReport
	if notice == nil || notice.Reason != "尚未收到這筆款項" || notice.Amount != 30000 || !notice.ReportedAt.Equal(time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)) {
		t.Fatalf("dismissed notice = %+v", notice)
	}

	view = shareView{}
	client.do(http.MethodGet, sharePath, nil, http.StatusOK, &view)
	if view.Payment.DismissedReport == nil || len(view.Payment.TransferReports) != 0 {
		t.Fatalf("client view = %+v", view.Payment)
	}

	*tc.clock = time.Date(2026, 12, 17, 2, 0, 0, 0, time.UTC)
	view = shareView{}
	client.do(http.MethodGet, sharePath, nil, http.StatusOK, &view)
	if view.Payment.DismissedReport != nil {
		t.Fatalf("notice after %d days = %+v", store.DismissNoticeDays, view.Payment.DismissedReport)
	}

	client.do(http.MethodPost, sharePath+"/transfer", transferInput(10000, "2026-12-17", ""), http.StatusCreated, &view)
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/dismiss", view.Payment.TransferReports[0].ID), nil, http.StatusOK, &dismissed)
	if dismissed.DismissedReport == nil || dismissed.DismissedReport.Reason != "" || dismissed.DismissedReport.Amount != 10000 {
		t.Fatalf("dismiss without reason = %+v", dismissed.DismissedReport)
	}
	*tc.clock = time.Date(2026, 12, 17, 3, 0, 0, 0, time.UTC)
	view = shareView{}
	client.do(http.MethodPost, sharePath+"/transfer", transferInput(10000, "2026-12-17", ""), http.StatusCreated, &view)
	if view.Payment.DismissedReport != nil {
		t.Fatalf("notice after a new report = %+v", view.Payment.DismissedReport)
	}
}

func TestDismissedReportNoticeEndsWithPayment(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	_, milestones := tc.requestedMilestoneFor("吳先生", 30000)
	client := tc.anonymous()
	sharePath := "/api/share/" + milestones[0].ShareToken
	var view shareView
	client.do(http.MethodPost, sharePath+"/transfer", transferInput(30000, "2026-12-01", ""), http.StatusCreated, &view)
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/dismiss", view.Payment.TransferReports[0].ID), store.TransferReportDismissInput{Reason: "金額不符"}, http.StatusOK, nil)

	*tc.clock = time.Date(2026, 12, 2, 2, 0, 0, 0, time.UTC)
	tc.recordPayment(milestones[0].ID, 10000, "2026-12-02", "")
	view = shareView{}
	client.do(http.MethodGet, sharePath, nil, http.StatusOK, &view)
	if view.Payment.DismissedReport != nil {
		t.Fatalf("notice after payment = %+v", view.Payment.DismissedReport)
	}
}
