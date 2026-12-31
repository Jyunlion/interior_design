package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type twoBills struct {
	caseID       int64
	design, sign store.PaymentMilestone
}

func (tc *testClient) billedTogether() twoBills {
	tc.t.Helper()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	caseID := tc.caseWithConfirmedQuote(616392)
	milestones := tc.setMilestones(caseID, 123278, 493114)
	var fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "簽約", "amount": 52259}, http.StatusCreated, &fee)
	return twoBills{caseID: caseID, design: tc.requestPayment(fee.ID), sign: tc.requestPayment(milestones[0].ID)}
}

func (b twoBills) transfer(sign, design int64) store.TransferReportInput {
	input := transferInput(sign+design, "2026-12-09", "67890")
	input.Bills = []store.TransferBillInput{{MilestoneID: b.sign.ID, Amount: sign}, {MilestoneID: b.design.ID, Amount: design}}
	return input
}

func transferPath(bill store.PaymentMilestone) string {
	return "/api/share/" + bill.ShareToken + "/transfer"
}

func (tc *testClient) bill(id int64) store.PaymentMilestone {
	tc.t.Helper()
	milestone, err := tc.store.GetPayment(tc.t.Context(), id)
	if err != nil {
		tc.t.Fatal(err)
	}
	return milestone
}

func TestOneTransferPaysSeveralBillsAndIsConfirmedOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	bills := tc.billedTogether()
	client := tc.anonymous()
	before := tc.sharedView(bills.sign.ShareToken)
	if before.OtherDue == nil || before.OtherDue.Total != 175537 || before.OtherDue.Lines[0].ReportableID != bills.design.ID {
		t.Fatalf("other due = %+v", before.OtherDue)
	}

	input := bills.transfer(123278, 52259)
	input.PhotoIDs = []int64{uploadedPhotoID(client, "/api/share/"+bills.sign.ShareToken+"/transfer-photos")}
	*tc.clock = tc.clock.Add(time.Hour)
	var after shareView
	client.do(http.MethodPost, transferPath(bills.sign), input, http.StatusCreated, &after)
	report := after.Payment.TransferReports[0]
	if after.OtherDue != nil || report.Amount != 123278 || report.BatchTotal != 175537 || report.PhotoID == nil {
		t.Fatalf("after report = %+v, other due %+v", report, after.OtherDue)
	}
	other := tc.sharedView(bills.design.ShareToken)
	if reports := other.Payment.TransferReports; other.OtherDue != nil || len(reports) != 1 || reports[0].Amount != 52259 || reports[0].BatchTotal != 175537 || reports[0].AccountLast5 != "67890" {
		t.Fatalf("other bill = %+v", reports)
	}
	if todos := tc.progressView(bills.caseID).Progress.Todos; len(todos) != 0 {
		t.Fatalf("reported bills are still to-dos: %+v", todos)
	}
	if summary := tc.caseSummary(bills.caseID); summary.PendingTransferReports != 1 {
		t.Fatalf("one transfer counts as %d", summary.PendingTransferReports)
	}
	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if activity[0].Title != "工程款（第 1 期）、設計費（簽約） NT$ 175,537（末五碼 67890）" || activity[1].Kind == store.ActivityTransferReported {
		t.Fatalf("activity = %+v", activity[:2])
	}
	client.do(http.MethodPost, transferPath(bills.sign), bills.transfer(123278, 52259), http.StatusConflict, nil)

	statement := "2026/12/10 跨行轉入 175,537 900,000 67890"
	line := tc.matchBankStatement(statement).Lines[0]
	if line.Confidence != domain.DepositAmountTail || line.Suggestion.Kind != store.BankMatchBatch || line.Suggestion.Amount != 175537 || line.Suggestion.ID != *report.BatchID {
		t.Fatalf("bank line = %+v suggestion %+v", line, line.Suggestion)
	}
	recordPath := fmt.Sprintf("/api/transfer-batches/%d/record", line.Suggestion.ID)
	tc.do(http.MethodPost, recordPath, store.TransferBatchInput{Amount: 175536}, http.StatusConflict, nil)
	var result store.TransferBatchResult
	tc.do(http.MethodPost, recordPath, store.TransferBatchInput{Amount: line.Amount, PaidOn: line.Date, AccountLast5: line.Tail}, http.StatusOK, &result)
	if len(result.Receipts) != 2 || result.Receipts[0].Amount != 123278 || result.Receipts[1].Amount != 52259 || result.Receipts[0].ShareToken == result.Receipts[1].ShareToken {
		t.Fatalf("receipts = %+v", result.Receipts)
	}
	for id, amount := range map[int64]int64{bills.sign.ID: 123278, bills.design.ID: 52259} {
		paid := tc.bill(id)
		if paid.Status != domain.PaymentPaid || paid.PaidAmount != amount || len(paid.Payments) != 1 || paid.Payments[0].PaidOn != "2026-12-10" || paid.Payments[0].AccountLast5 != "67890" {
			t.Fatalf("paid bill = %+v", paid)
		}
	}
	again := tc.matchBankStatement(statement).Lines[0]
	if again.Confidence != domain.DepositRecorded || again.Recorded == nil || again.Recorded.Name != "工程款（第 1 期）、設計費（簽約）" {
		t.Fatalf("after confirming = %+v recorded %+v", again, again.Recorded)
	}
	tc.do(http.MethodPost, recordPath, nil, http.StatusConflict, nil)
}

func TestOneTransferForSeveralBillsMustFitWhatIsStillUnreported(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	bills := tc.billedTogether()
	client := tc.anonymous()
	stranger := tc.billedTogether()
	path := transferPath(bills.sign)

	wrongSum := bills.transfer(123278, 52259)
	wrongSum.Amount = 175536
	twice := transferInput(2000, "2026-12-09", "")
	twice.Bills = []store.TransferBillInput{{MilestoneID: bills.sign.ID, Amount: 1000}, {MilestoneID: bills.sign.ID, Amount: 1000}}
	negative := bills.transfer(1000, -1)
	for name, input := range map[string]store.TransferReportInput{"wrong sum": wrongSum, "same bill twice": twice, "negative": negative} {
		t.Run(name, func(t *testing.T) {
			client.do(http.MethodPost, path, input, http.StatusBadRequest, nil)
		})
	}
	foreign := transferInput(2000, "2026-12-09", "")
	foreign.Bills = []store.TransferBillInput{{MilestoneID: bills.sign.ID, Amount: 1000}, {MilestoneID: stranger.design.ID, Amount: 1000}}
	client.do(http.MethodPost, path, foreign, http.StatusConflict, nil)
	foreign.Bills = foreign.Bills[1:]
	foreign.Amount = 1000
	client.do(http.MethodPost, path, foreign, http.StatusConflict, nil)

	tc.recordPayment(bills.design.ID, 2259, "2026-12-05", "")
	client.do(http.MethodPost, path, bills.transfer(123278, 52259), http.StatusConflict, nil)
	client.do(http.MethodPost, transferPath(bills.design), transferInput(20000, "2026-12-09", ""), http.StatusCreated, nil)
	client.do(http.MethodPost, path, bills.transfer(123278, 30001), http.StatusConflict, nil)
	if reports := tc.bill(bills.sign.ID).TransferReports; len(reports) != 0 {
		t.Fatalf("a refused transfer left %+v", reports)
	}
	client.do(http.MethodPost, path, bills.transfer(100000, 30000), http.StatusCreated, nil)
	view := tc.sharedView(bills.design.ShareToken)
	want := &shareOtherDue{Lines: []shareOtherDueLine{{Name: "工程款（第 1 期）", Amount: 23278, DueOn: "2026-12-17", ReportableID: bills.sign.ID}}, Total: 23278}
	if !reflect.DeepEqual(view.OtherDue, want) {
		t.Fatalf("still unreported = %+v", view.OtherDue)
	}
}

func TestAPaidBillStillTakesTheTransferForTheOtherOpenBills(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	bills := tc.billedTogether()
	client := tc.anonymous()
	tc.recordPayment(bills.sign.ID, 123278, "2026-12-05", "")
	client.do(http.MethodPost, transferPath(bills.sign), transferInput(52259, "2026-12-09", ""), http.StatusConflict, nil)

	input := transferInput(52259, "2026-12-09", "67890")
	input.Bills = []store.TransferBillInput{{MilestoneID: bills.design.ID, Amount: 52259}}
	input.PhotoIDs = []int64{uploadedPhotoID(client, "/api/share/"+bills.sign.ShareToken+"/transfer-photos")}
	var after shareView
	client.do(http.MethodPost, transferPath(bills.sign), input, http.StatusCreated, &after)
	if after.OtherDue != nil || len(after.Payment.TransferReports) != 0 {
		t.Fatalf("paid bill after the report = %+v, other due %+v", after.Payment.TransferReports, after.OtherDue)
	}
	reports := tc.bill(bills.design.ID).TransferReports
	if len(reports) != 1 || reports[0].Amount != 52259 || reports[0].PhotoID == nil || *reports[0].PhotoID != input.PhotoIDs[0] {
		t.Fatalf("open bill = %+v", reports)
	}
	client.uploadPhotoTo("/api/share/"+bills.sign.ShareToken+"/transfer-photos", http.StatusConflict, nil)
}

func TestOneTransferLeavesOutABillWithdrawnInTheMeantime(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	bills := tc.billedTogether()
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/withdraw", bills.design.ID), nil, http.StatusOK, nil)
	tc.anonymous().do(http.MethodPost, transferPath(bills.sign), bills.transfer(123278, 52259), http.StatusConflict, nil)
	tc.requestPayment(bills.design.ID)
	tc.anonymous().do(http.MethodPost, transferPath(bills.sign), bills.transfer(123278, 52259), http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/withdraw", bills.design.ID), nil, http.StatusConflict, nil)
}

func TestSendingTheSameTransferTwiceAtOnceKeepsOne(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.useProductionPool()
	tc.login()
	bills := tc.billedTogether()
	var sending sync.WaitGroup
	for range 5 {
		sending.Go(func() {
			_ = tc.store.ReportTransfer(t.Context(), bills.sign.ID, bills.transfer(123278, 52259), "")
		})
	}
	sending.Wait()
	if sign, design := tc.bill(bills.sign.ID), tc.bill(bills.design.ID); len(sign.TransferReports) != 1 || len(design.TransferReports) != 1 {
		t.Fatalf("reports = %+v / %+v", sign.TransferReports, design.TransferReports)
	}
}

func TestDesignerCorrectsOneTransferBeforeConfirming(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	bills := tc.billedTogether()
	tc.anonymous().do(http.MethodPost, transferPath(bills.sign), bills.transfer(123278, 52259), http.StatusCreated, nil)
	sign, design := tc.bill(bills.sign.ID).TransferReports[0], tc.bill(bills.design.ID).TransferReports[0]
	path := fmt.Sprintf("/api/transfer-batches/%d/record", *sign.BatchID)
	parts := func(first, second int64) []store.TransferBatchPart {
		return []store.TransferBatchPart{{ReportID: sign.ID, Amount: first}, {ReportID: design.ID, Amount: second}}
	}
	tc.do(http.MethodPost, path, store.TransferBatchInput{PaidOn: "2026-12-08", Parts: parts(123278, 0)}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, store.TransferBatchInput{PaidOn: "12/8", Parts: parts(123278, 52000)}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path, store.TransferBatchInput{PaidOn: "2026-12-08", Parts: parts(123278, 52000)[:1]}, http.StatusConflict, nil)
	if untouched := tc.bill(bills.sign.ID); untouched.PaidAmount != 0 {
		t.Fatalf("a refused correction recorded %+v", untouched)
	}
	tc.do(http.MethodPost, path, store.TransferBatchInput{Amount: 175278, PaidOn: "2026-12-08", AccountLast5: "11111", Parts: parts(123278, 52000)}, http.StatusOK, nil)
	partly := tc.bill(bills.design.ID)
	if partly.Status != domain.PaymentPartial || partly.PaidAmount != 52000 || partly.Payments[0].PaidOn != "2026-12-08" || partly.Payments[0].AccountLast5 != "11111" || len(partly.TransferReports) != 0 {
		t.Fatalf("corrected bill = %+v", partly)
	}
}

func TestDesignerRejectsOneTransferAsAWhole(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	bills := tc.billedTogether()
	client := tc.anonymous()
	client.do(http.MethodPost, transferPath(bills.sign), bills.transfer(123278, 52259), http.StatusCreated, nil)
	path := fmt.Sprintf("/api/transfer-batches/%d/dismiss", *tc.bill(bills.sign.ID).TransferReports[0].BatchID)
	client.do(http.MethodPost, path, nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodPost, "/api/transfer-batches/999999/dismiss", nil, http.StatusNotFound, nil)
	tc.do(http.MethodPost, path, store.TransferReportDismissInput{Reason: strings.Repeat("字", 101)}, http.StatusBadRequest, nil)
	var dismissal store.TransferBatchDismissal
	tc.do(http.MethodPost, path, store.TransferReportDismissInput{Reason: " 金額不符 "}, http.StatusOK, &dismissal)
	if dismissal.Report.Amount != 175537 || dismissal.Report.Reason != "金額不符" || dismissal.ShareToken != bills.sign.ShareToken || !reflect.DeepEqual(dismissal.Names, []string{"工程款（第 1 期）", "設計費（簽約）"}) {
		t.Fatalf("dismissal = %+v", dismissal)
	}
	for _, token := range []string{bills.sign.ShareToken, bills.design.ShareToken} {
		view := tc.sharedView(token)
		if notice := view.Payment.DismissedReport; notice == nil || notice.Amount != 175537 || notice.Reason != "金額不符" || len(view.Payment.TransferReports) != 0 || view.OtherDue.Total != 175537 {
			t.Fatalf("client view = %+v, other due %+v", view.Payment, view.OtherDue)
		}
	}
	tc.do(http.MethodPost, path, nil, http.StatusConflict, nil)
	client.do(http.MethodPost, transferPath(bills.design), bills.transfer(123278, 52259), http.StatusCreated, nil)
}

func TestABillPaidByHandLeavesOnlyTheRestOfTheTransfer(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	bills := tc.billedTogether()
	client := tc.anonymous()
	client.do(http.MethodPost, transferPath(bills.sign), bills.transfer(123278, 52259), http.StatusCreated, nil)
	batchID := *tc.bill(bills.sign.ID).TransferReports[0].BatchID
	tc.recordPayment(bills.design.ID, 52259, "2026-12-09", "")
	if rest := tc.bill(bills.sign.ID).TransferReports[0]; rest.BatchTotal != 123278 {
		t.Fatalf("rest of the transfer = %+v", rest)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-batches/%d/record", batchID), store.TransferBatchInput{Amount: 175537}, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-batches/%d/record", batchID), store.TransferBatchInput{Amount: 123278}, http.StatusOK, nil)
	if sign, design := tc.bill(bills.sign.ID), tc.bill(bills.design.ID); sign.PaidAmount != 123278 || design.PaidAmount != 52259 || len(design.Payments) != 1 {
		t.Fatalf("paid = %+v / %+v", sign, design)
	}
}

func TestSettlementLinkSplitsTheTransferItself(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	_, milestones, token := tc.confirmedSettlementWithRequests()
	client := tc.anonymous()
	client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "王小明"}, http.StatusOK, nil)
	input := transferInput(2000, "2026-12-09", "")
	input.Bills = []store.TransferBillInput{{MilestoneID: milestones[1].ID, Amount: 1000}, {MilestoneID: milestones[2].ID, Amount: 1000}}
	client.do(http.MethodPost, "/api/share/"+token+"/transfer", input, http.StatusBadRequest, nil)
}
