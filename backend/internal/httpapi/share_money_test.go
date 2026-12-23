package httpapi

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) progressMoney(token string) (shareMoney, string) {
	tc.t.Helper()
	response, err := http.Get(tc.server.URL + "/api/share/" + token)
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(response.Body)
	if err != nil || response.StatusCode != http.StatusOK {
		tc.t.Fatalf("progress: %d %v %s", response.StatusCode, err, body)
	}
	var view shareView
	if err := json.Unmarshal(body, &view); err != nil || view.Progress == nil {
		tc.t.Fatalf("decode progress: %v %s", err, body)
	}
	return view.Progress.Money, string(body)
}

func moneyLineSummary(lines []shareMoneyLine) string {
	parts := make([]string, len(lines))
	for i, line := range lines {
		parts[i] = fmt.Sprintf("%s|%d|%s|due=%s|paid=%s/%d|%s|ret=%t/%s/%t|token=%t",
			line.Name, line.Amount, line.Status, line.DueOn, line.PaidOn, line.PaidAmount, line.ReceiptNo,
			line.Retention, line.RetentionDueOn, line.RetentionDue, line.Token != "")
	}
	return strings.Join(parts, "\n")
}

func sectionTotals(section shareMoneySection) string {
	return fmt.Sprintf("%d/%d/%d", section.Total, section.Paid, section.Remaining)
}

func (tc *testClient) requestPayment(id int64) store.PaymentMilestone {
	tc.t.Helper()
	var milestone store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", id), nil, http.StatusOK, &milestone)
	return milestone
}

func TestProgressShowsPaymentOverview(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.discountedCase()
	tc.approvedChangeOrder(caseID, "追加層板", 1000, 30000)
	ms := tc.setMilestones(caseID, 200000, 280000, 50000)
	tc.setRetention(ms[2].ID, 12, http.StatusOK)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)

	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[0].ID), store.PaymentInput{PaidAmount: 200000, PaidOn: "2026-12-01", ReceiptNo: "AB-1"}, http.StatusOK, nil)
	second := tc.requestPayment(ms[1].ID)
	var survey, fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "丈量費", "amount": 3000}, http.StatusCreated, &survey)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", survey.ID), store.PaymentInput{PaidAmount: 3000, PaidOn: "2026-11-20"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "設計費", "amount": 60000}, http.StatusCreated, &fee)
	fee = tc.requestPayment(fee.ID)

	fridge := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-20", Payee: "全國電子", Amount: 32000, Note: "冰箱", Paid: true, Reimbursable: true})
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-21", Payee: "冠軍建材", Amount: 18000, Note: "業主自選磁磚", Paid: true, Reimbursable: true})
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-22", Payee: "阿明水電", Trade: "水電", Amount: 80000, Paid: true})
	var advance store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/advances", caseID), store.AdvanceBillInput{ExpenseIDs: []int64{fridge.ID}}, http.StatusCreated, &advance)

	var other store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "別人的案子"}, http.StatusCreated, &other)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", other.ID), map[string]any{"name": "別案設計費", "amount": 99000}, http.StatusCreated, nil)

	money, body := tc.progressMoney(progress.Token)
	if !money.ContractReady || sectionTotals(money.Construction) != "530000/200000/280000" || money.RetentionHeld != 50000 {
		t.Fatalf("construction totals: %+v held %d", money.Construction, money.RetentionHeld)
	}
	want := strings.Join([]string{
		"第 1 期|200000|paid|due=|paid=2026-12-01/200000|AB-1|ret=false//false|token=true",
		"第 2 期|280000|requested|due=2026-12-08|paid=/0||ret=false//false|token=true",
		"第 3 期|50000|pending|due=|paid=/0||ret=true//false|token=false",
	}, "\n")
	if got := moneyLineSummary(money.Construction.Lines); got != want {
		t.Fatalf("construction lines:\n%s\nwant:\n%s", got, want)
	}
	if money.Construction.Lines[1].Token != second.ShareToken || second.ShareToken == "" {
		t.Fatalf("requested milestone token %q, want %q", money.Construction.Lines[1].Token, second.ShareToken)
	}
	if sectionTotals(money.DesignFees) != "63000/3000/60000" || money.DesignFees.Lines[1].Token != fee.ShareToken {
		t.Fatalf("design fees: %+v", money.DesignFees)
	}
	if len(money.Advances.Lines) != 0 || sectionTotals(money.Advances) != "0/0/0" {
		t.Fatalf("unrequested advance shown: %+v", money.Advances)
	}
	if money.PaidTotal != 203000 || money.RemainingTotal != 340000 {
		t.Fatalf("overall paid/remaining = %d/%d", money.PaidTotal, money.RemainingTotal)
	}
	for _, secret := range []string{"冰箱", "全國電子", "業主自選磁磚", "冠軍建材", "阿明水電", "別人的案子", "別案設計費", "unitCost", "advanceItems"} {
		if strings.Contains(body, secret) {
			t.Errorf("progress link leaks %q", secret)
		}
	}

	advance = tc.requestPayment(advance.ID)
	*tc.clock = tc.clock.Add(8 * 24 * time.Hour)
	money, body = tc.progressMoney(progress.Token)
	if got := moneyLineSummary(money.Advances.Lines); got != "代墊款|32000|overdue|due=2026-12-08|paid=/0||ret=false//false|token=true" ||
		money.Advances.Lines[0].Token != advance.ShareToken || sectionTotals(money.Advances) != "32000/0/32000" {
		t.Fatalf("advances after request: %s %+v", got, money.Advances)
	}
	if money.Construction.Lines[1].Status != domain.PaymentOverdue || money.RemainingTotal != 372000 {
		t.Fatalf("after due date: %+v remaining %d", money.Construction.Lines[1], money.RemainingTotal)
	}
	for _, secret := range []string{"冰箱", "全國電子", "業主自選磁磚"} {
		if strings.Contains(body, secret) {
			t.Errorf("progress link leaks advance detail %q", secret)
		}
	}

	tc.acceptCase(caseID)
	*tc.clock = time.Date(2027, 12, 10, 9, 0, 0, 0, time.UTC)
	tc.login()
	money, _ = tc.progressMoney(progress.Token)
	retention := money.Construction.Lines[2]
	if !retention.Retention || !retention.RetentionDue || retention.RetentionDueOn != "2027-12-09" || money.RetentionHeld != 0 ||
		money.Construction.Remaining != 330000 {
		t.Fatalf("retention once due: %+v held %d remaining %d", retention, money.RetentionHeld, money.Construction.Remaining)
	}
}

func TestShareMoneyBeforeQuoteConfirmed(t *testing.T) {
	t.Parallel()
	paidAt := time.Date(2026, 11, 30, 16, 30, 0, 0, time.UTC)
	fee := store.PaymentMilestone{Name: "丈量費", Amount: 3000, Status: domain.PaymentPaid, PaidAt: &paidAt, PaidAmount: 3000}
	draft := store.PaymentMilestone{Name: "代墊款", Amount: 5000, Status: domain.PaymentPending}
	totals := domain.Settlement{PaidTotal: 0, DesignFeeTotal: 3000, DesignPaidTotal: 3000, ContractTotal: 0, Balance: -1000}
	money := buildShareMoney(shareMoneySources{Totals: totals, DesignFees: []store.PaymentMilestone{fee}, Advances: []store.PaymentMilestone{draft}})
	if money.ContractReady || sectionTotals(money.Construction) != "0/0/0" || money.Construction.Lines == nil {
		t.Fatalf("construction without quote: %+v", money.Construction)
	}
	if money.DesignFees.Lines[0].PaidOn != "2026-12-01" || money.PaidTotal != 3000 || money.RemainingTotal != 0 || len(money.Advances.Lines) != 0 {
		t.Fatalf("money without quote: %+v", money)
	}
}

func TestShareMoneyExpectedTiming(t *testing.T) {
	t.Parallel()
	requestedAt := time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	payments := []store.PaymentMilestone{
		{Name: "開工", Amount: 100, Status: domain.PaymentRequested, RequestedAt: &requestedAt},
		{Name: "木作完成", Amount: 100, Status: domain.PaymentPending, Trigger: &store.MilestoneTrigger{Kind: domain.BillingTriggerTradeDone, Trade: "木作"}},
		{Name: "油漆完成", Amount: 100, Status: domain.PaymentPending, Trigger: &store.MilestoneTrigger{Kind: domain.BillingTriggerNone}},
		{Name: "驗收", Amount: 100, Status: domain.PaymentPending, Trigger: &store.MilestoneTrigger{Kind: domain.BillingTriggerAccepted, Ready: true}},
		{Name: "尾款", Amount: 100, Status: domain.PaymentPending},
		{Name: "保固金", Amount: 50, Status: domain.PaymentPending, RetentionMonths: 12},
	}
	sources := shareMoneySources{Ready: true, Payments: payments, Case: store.Case{CaseInput: store.CaseInput{StartOn: "2026-12-01", FinishOn: "2027-01-30"}},
		Today: time.Date(2026, 12, 10, 16, 30, 0, 0, time.UTC)}
	summarize := func(money shareMoney) string {
		parts := []string{}
		for _, line := range money.Construction.Lines {
			if line.Expected == nil {
				parts = append(parts, line.Name+":-")
				continue
			}
			parts = append(parts, fmt.Sprintf("%s:%s/%s/%t/%s", line.Name, line.Expected.After, line.Expected.Trade, line.Expected.Soon, line.Expected.On))
		}
		return strings.Join(parts, " ")
	}
	want := "開工:- 木作完成:trade_done/木作/false/ 油漆完成://false/2026-12-31 驗收:accepted//true/ 尾款://false/2027-01-30 保固金:-"
	if got := summarize(buildShareMoney(sources)); got != want {
		t.Fatalf("expected timing:\n%s\nwant:\n%s", got, want)
	}

	sources.Today = time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)
	want = "開工:- 木作完成:trade_done/木作/false/ 油漆完成:- 驗收:accepted//true/ 尾款://false/2027-01-30 保固金:-"
	if got := summarize(buildShareMoney(sources)); got != want {
		t.Fatalf("past estimates should be hidden:\n%s\nwant:\n%s", got, want)
	}

	sources.Case.StartOn = ""
	want = "開工:- 木作完成:trade_done/木作/false/ 油漆完成:- 驗收:accepted//true/ 尾款:- 保固金:-"
	if got := summarize(buildShareMoney(sources)); got != want {
		t.Fatalf("without planned dates:\n%s\nwant:\n%s", got, want)
	}
}

func TestShareMoneyShowsChangeOrderDeltasAndReceiptLinks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	ms := tc.setMilestones(caseID, 50000, 40000, 10000)
	first := tc.requestPayment(ms[0].ID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[0].ID), store.PaymentInput{PaidAmount: 50000, PaidOn: "2026-12-01"}, http.StatusOK, nil)
	tc.approvedChangeOrder(caseID, "取消天花板", -1000, 15000)
	tc.approvedChangeOrder(caseID, "加做書櫃", 1000, 12000)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)

	money, body := tc.progressMoney(progress.Token)
	lines := money.Construction.Lines
	if lines[0].Status != domain.PaymentPaid || lines[0].Token == "" || lines[0].Token != first.ShareToken {
		t.Fatalf("paid line should link to its receipt: %+v (want token %q)", lines[0], first.ShareToken)
	}
	deltas := func(line shareMoneyLine) string { return fmt.Sprint(line.ChangeOrders) }
	if got := deltas(lines[0]); got != "[]" {
		t.Errorf("paid line deltas = %s", got)
	}
	if got := deltas(lines[1]); got != "[{1 -5000} {2 12000}]" || lines[1].Amount != 47000 {
		t.Errorf("second line = %s amount %d", got, lines[1].Amount)
	}
	if got := deltas(lines[2]); got != "[{1 -10000}]" || lines[2].Amount != 0 {
		t.Errorf("third line = %s amount %d", got, lines[2].Amount)
	}
	if strings.Contains(body, "unitCost") {
		t.Error("progress link leaks costs")
	}
}

func TestProgressOpensReceiptForMilestonePaidWithoutRequest(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	ms := tc.setMilestones(caseID, 60000, 40000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[0].ID), store.PaymentInput{PaidAmount: 60000, PaidOn: "2026-12-01", ReceiptNo: "AB-1"}, http.StatusOK, nil)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)

	money, _ := tc.progressMoney(progress.Token)
	lines := money.Construction.Lines
	if lines[0].Status != domain.PaymentPaid || lines[0].Token == "" {
		t.Fatalf("paid line without a request should link to its receipt: %+v", lines[0])
	}
	if lines[1].Token != "" {
		t.Errorf("unpaid, unrequested line should have no link: %+v", lines[1])
	}
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+lines[0].Token, nil, http.StatusOK, &view)
	if view.Kind != store.SharePayment || view.Payment == nil || view.Payment.ID != ms[0].ID || view.Payment.ReceiptNo != "AB-1" {
		t.Fatalf("receipt view = %+v", view)
	}
}
