package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func installmentSummary(plan *shareInstallments) string {
	if plan == nil {
		return "<nil>"
	}
	current := -1
	if plan.Current != nil {
		current = *plan.Current
	}
	lines := make([]string, len(plan.Lines))
	for i, line := range plan.Lines {
		expected := ""
		if line.Expected != nil {
			expected = string(line.Expected.After) + line.Expected.Trade
		}
		lines[i] = fmt.Sprintf("%s|%d|%s|paid=%d|ret=%t|exp=%s|token=%t", line.Name, line.Amount, line.Status, line.PaidAmount, line.Retention, expected, line.Token != "")
	}
	return fmt.Sprintf("planned=%t current=%d paid=%d this=%d after=%d\n%s", plan.Planned, current, plan.Paid, plan.ThisTime, plan.After, strings.Join(lines, "\n"))
}

func (tc *testClient) shareInstallmentsOf(token string) (*shareInstallments, string) {
	tc.t.Helper()
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	body := tc.anonymous().rawGet("/api/share/" + token)
	return view.Installments, body
}

func TestQuoteLinkShowsInstallmentSchedule(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("分期報價")
	draft := tc.draftQuoteVersion(caseID, map[string]any{"trade": "木作", "name": "系統櫃", "unit": "式", "quantityMilli": 1000, "unitPrice": 500000, "unitCost": 314159})
	ms := tc.setMilestones(caseID, 150000, 300000, 50000)
	tc.scheduleTrade(caseID, "木作", "2027-01-10")
	tc.setTrigger(ms[1].ID, domain.BillingTriggerTradeDone, "木作", http.StatusOK)
	tc.setRetention(ms[2].ID, 12, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", draft.ID), nil, http.StatusOK, &draft)

	plan, body := tc.shareInstallmentsOf(draft.ShareToken)
	want := strings.Join([]string{
		"planned=true current=-1 paid=0 this=0 after=0",
		"第 1 期|150000|pending|paid=0|ret=false|exp=quote_confirmed|token=false",
		"第 2 期|300000|pending|paid=0|ret=false|exp=trade_done木作|token=false",
		"第 3 期|50000|pending|paid=0|ret=true|exp=|token=false",
	}, "\n")
	if got := installmentSummary(plan); got != want {
		t.Fatalf("planned schedule:\n%s\nwant:\n%s", got, want)
	}
	if strings.Contains(body, "314159") || strings.Contains(body, "unitCost") {
		t.Fatalf("quote link leaks cost: %s", body)
	}

	tc.anonymous().do(http.MethodPost, "/api/share/"+draft.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[0].ID), store.PaymentInput{PaidAmount: 150000, PaidOn: "2026-12-01"}, http.StatusOK, nil)
	tc.requestPayment(ms[1].ID)
	plan, _ = tc.shareInstallmentsOf(draft.ShareToken)
	want = strings.Join([]string{
		"planned=false current=-1 paid=150000 this=0 after=350000",
		"第 1 期|150000|paid|paid=150000|ret=false|exp=|token=false",
		"第 2 期|300000|requested|paid=0|ret=false|exp=|token=false",
		"第 3 期|50000|pending|paid=0|ret=true|exp=|token=false",
	}, "\n")
	if got := installmentSummary(plan); got != want {
		t.Fatalf("confirmed schedule:\n%s\nwant:\n%s", got, want)
	}

	plainCase := tc.newCase("沒有分期")
	plain := tc.draftQuoteVersion(plainCase, item("木作", "系統櫃", "式", 1000, 50000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", plain.ID), nil, http.StatusOK, &plain)
	if plan, _ := tc.shareInstallmentsOf(plain.ShareToken); plan != nil {
		t.Fatalf("schedule without milestones: %s", installmentSummary(plan))
	}
}

func TestPaymentLinkHighlightsThisInstallment(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.discountedCase()
	ms := tc.setMilestones(caseID, 150000, 200000, 100000, 50000)
	tc.setRetention(ms[3].ID, 12, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[0].ID), store.PaymentInput{PaidAmount: 150000, PaidOn: "2026-12-01"}, http.StatusOK, nil)
	second := tc.requestPayment(ms[1].ID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", ms[1].ID), store.PaymentInput{PaidAmount: 50000, PaidOn: "2026-12-05"}, http.StatusOK, nil)

	plan, body := tc.shareInstallmentsOf(second.ShareToken)
	want := strings.Join([]string{
		"planned=false current=1 paid=200000 this=150000 after=150000",
		"第 1 期|150000|paid|paid=150000|ret=false|exp=|token=false",
		"第 2 期|200000|partial|paid=50000|ret=false|exp=|token=false",
		"第 3 期|100000|pending|paid=0|ret=false|exp=|token=false",
		"第 4 期|50000|pending|paid=0|ret=true|exp=|token=false",
	}, "\n")
	if got := installmentSummary(plan); got != want {
		t.Fatalf("payment schedule:\n%s\nwant:\n%s", got, want)
	}
	if strings.Contains(body, "300000") || strings.Contains(body, "unitCost") {
		t.Fatalf("payment link leaks cost: %s", body)
	}

	var fee, other store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "設計費一期", "amount": 30000}, http.StatusCreated, &fee)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "設計費二期", "amount": 20000}, http.StatusCreated, &other)
	fee = tc.requestPayment(fee.ID)
	plan, _ = tc.shareInstallmentsOf(fee.ShareToken)
	want = strings.Join([]string{
		"planned=false current=0 paid=0 this=30000 after=20000",
		"設計費一期|30000|requested|paid=0|ret=false|exp=|token=false",
		"設計費二期|20000|pending|paid=0|ret=false|exp=|token=false",
	}, "\n")
	if got := installmentSummary(plan); got != want {
		t.Fatalf("design fee schedule:\n%s\nwant:\n%s", got, want)
	}
}

func (tc *testClient) dueOnProgressPage(token string) int64 {
	tc.t.Helper()
	money := tc.sharedView(token).Progress.Money
	var due int64
	for _, line := range slices.Concat(money.Construction.Lines, money.DesignFees.Lines, money.Advances.Lines) {
		if line.Status != domain.PaymentPending && line.Status != domain.PaymentPaid {
			due += max(line.Amount-line.PaidAmount-line.ReportedAmount, 0)
		}
	}
	return due
}

func TestPaymentLinkSeparatesOtherRequestedFromNotRequested(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(1902001)
	ms := tc.setMilestones(caseID, 441000, 509333, 475833, 475835)
	tc.recordPayment(ms[0].ID, 441000, "2026-12-01", "")
	second, third := tc.requestPayment(ms[1].ID), tc.requestPayment(ms[2].ID)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)

	view := tc.sharedView(second.ShareToken)
	want := &shareOtherDue{Lines: []shareOtherDueLine{{Name: "工程款（第 3 期）", Amount: 475833, DueOn: "2026-12-08", ReportableID: third.ID}}, Total: 985166}
	if !reflect.DeepEqual(view.OtherDue, want) {
		t.Fatalf("other due = %+v, want %+v", view.OtherDue, want)
	}
	plan := view.Installments
	if plan.Paid != 441000 || plan.ThisTime != 985166 || plan.After != 475835 || plan.Paid+plan.ThisTime+plan.After != 1902001 {
		t.Fatalf("plan %s", installmentSummary(plan))
	}
	if due := tc.dueOnProgressPage(progress.Token); due != 985166 {
		t.Fatalf("progress page due = %d", due)
	}

	var fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "設計費尾款", "amount": 30001}, http.StatusCreated, &fee)
	fee = tc.requestPayment(fee.ID)
	tc.setPaymentDue(ms[2].ID, "2026-12-20", http.StatusOK)
	tc.recordPayment(ms[2].ID, 75833, "2026-12-02", "")
	tc.anonymous().do(http.MethodPost, "/api/share/"+second.ShareToken+"/transfer", store.TransferReportInput{Amount: 9333, TransferredOn: "2026-12-01"}, http.StatusCreated, nil)
	wants := map[string]*shareOtherDue{
		second.ShareToken: {Lines: []shareOtherDueLine{{Name: "設計費尾款", Amount: 30001, DueOn: "2026-12-08", ReportableID: fee.ID}, {Name: "工程款（第 3 期）", Amount: 400000, DueOn: "2026-12-20", ReportableID: third.ID}}, Total: 930001},
		third.ShareToken:  {Lines: []shareOtherDueLine{{Name: "工程款（第 2 期）", Amount: 500000, DueOn: "2026-12-08", ReportableID: second.ID}, {Name: "設計費尾款", Amount: 30001, DueOn: "2026-12-08", ReportableID: fee.ID}}, Total: 930001},
		fee.ShareToken:    {Lines: []shareOtherDueLine{{Name: "工程款（第 2 期）", Amount: 500000, DueOn: "2026-12-08", ReportableID: second.ID}, {Name: "工程款（第 3 期）", Amount: 400000, DueOn: "2026-12-20", ReportableID: third.ID}}, Total: 930001},
	}
	for token, want := range wants {
		if got := tc.sharedView(token).OtherDue; !reflect.DeepEqual(got, want) {
			t.Fatalf("other due = %+v, want %+v", got, want)
		}
		if body := tc.anonymous().rawGet("/api/share/" + token); strings.Count(body, second.ShareToken)+strings.Count(body, third.ShareToken)+strings.Count(body, fee.ShareToken) > 1 {
			t.Fatalf("payment link leaks another payment link: %s", body)
		}
	}
	if due := tc.dueOnProgressPage(progress.Token); due != 930001 {
		t.Fatalf("progress page due = %d", due)
	}

	tc.recordPayment(ms[2].ID, 400000, "2026-12-02", "")
	tc.recordPayment(fee.ID, 30001, "2026-12-02", "")
	if got := tc.sharedView(second.ShareToken).OtherDue; got != nil {
		t.Fatalf("nothing else is due: %+v", got)
	}
}

func TestThisTimeCoversEveryBilledInstallment(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(1000000)
	ms := tc.setMilestones(caseID, 200000, 300000, 250000, 150000, 100000)
	tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/retention", ms[4].ID), map[string]any{"retentionMonths": 12}, http.StatusOK, nil)
	var fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "設計費", "amount": 60000}, http.StatusCreated, &fee)
	first, second, third := tc.requestPayment(ms[0].ID), tc.requestPayment(ms[1].ID), tc.requestPayment(ms[2].ID)
	fee = tc.requestPayment(fee.ID)
	check := func(name, token string, paid, thisTime, after int64) {
		t.Helper()
		if plan := tc.sharedView(token).Installments; plan.Paid != paid || plan.ThisTime != thisTime || plan.After != after {
			t.Fatalf("%s: paid %d, this time %d, after %d; want %d, %d, %d", name, plan.Paid, plan.ThisTime, plan.After, paid, thisTime, after)
		}
	}
	for _, bill := range []store.PaymentMilestone{first, second, third} {
		check("billed together", bill.ShareToken, 0, 750000, 250000)
	}
	check("the design fee is counted apart", fee.ShareToken, 0, 60000, 0)

	tc.recordPayment(ms[0].ID, 50000, "2026-12-02", "")
	check("part paid", second.ShareToken, 50000, 700000, 250000)
	tc.recordPayment(ms[0].ID, 150000, "2026-12-03", "")
	check("paid bill leaves", first.ShareToken, 200000, 550000, 250000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/withdraw", ms[2].ID), nil, http.StatusOK, nil)
	check("withdrawn bill waits again", second.ShareToken, 200000, 300000, 500000)
}

func TestConfirmedQuoteTellsHowMuchSignedChangesAddToItsInstalments(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("變更單後的報價")
	draft := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 2765000))
	tc.setMilestones(caseID, 1000000, 1000000, 765000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", draft.ID), nil, http.StatusOK, &draft)
	if plan, _ := tc.shareInstallmentsOf(draft.ShareToken); plan.QuoteGap != "" {
		t.Fatalf("before signing = %+v", plan)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+draft.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	tc.approvedChangeOrder(caseID, "追加書櫃", 1000, 120000)
	tc.approvedChangeOrder(caseID, "少做窗簾盒", -1000, 30000)

	plan, _ := tc.shareInstallmentsOf(draft.ShareToken)
	var total int64
	for _, line := range plan.Lines {
		total += line.Amount
	}
	gap := "報價 NT$ 2,765,000 ＋ 已簽變更單 NT$ 90,000 ＝ 各期合計 NT$ 2,855,000"
	if total != 2855000 || plan.QuoteGap != gap {
		t.Fatalf("instalments %d, gap %q", total, plan.QuoteGap)
	}
	firstToken := draft.ShareToken

	revision := tc.sentRevision(caseID, 2700000)
	revised := "報價 NT$ 2,700,000 ＋ 已簽變更單 NT$ 90,000 ＝ 各期合計 NT$ 2,790,000"
	if plan, _ := tc.shareInstallmentsOf(revision.ShareToken); !plan.Planned || plan.QuoteGap != revised {
		t.Fatalf("a new version waiting for the client = %+v", plan)
	}
	if found := tc.paymentsOf(caseID).Reconciliation; found == nil || found.Version != 1 || found.Total != 2855000 || found.Text != gap {
		t.Fatalf("the designer sees %+v", found)
	}
	file, _, _ := tc.downloadXLSX(fmt.Sprintf("/api/quotes/%d/quote.xlsx", revision.ID))
	if rowLabelled(sheetRows(t, file), revised) == nil {
		t.Fatalf("the Excel file does not explain the gap: %q", sheetRows(t, file))
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+revision.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	if plan, _ := tc.shareInstallmentsOf(firstToken); plan.QuoteGap != "各期目前照第 2 版報價排："+revised {
		t.Fatalf("the replaced version says %q", plan.QuoteGap)
	}
}

func TestQuoteExcelListsAnInstalmentWhoseRequestWasTakenBack(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(210000)
	milestones := tc.setMilestones(caseID, 63000, 147000)
	tc.requestMilestone(milestones[0])
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/withdraw", milestones[0].ID), nil, http.StatusOK, nil)
	var quotes []store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusOK, &quotes)
	file, _, _ := tc.downloadXLSX(fmt.Sprintf("/api/quotes/%d/quote.xlsx", quotes[0].ID))
	if got := rowAmount(rowLabelled(sheetRows(t, file), "第 1 期　第 1 期")); got != "63000" {
		t.Fatalf("first instalment = %q in %q", got, sheetRows(t, file))
	}
}
