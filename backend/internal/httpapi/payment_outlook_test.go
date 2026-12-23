package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) clientEstimates(caseID int64) string {
	tc.t.Helper()
	return estimatesOf(tc.progressView(caseID).Progress.Money.Construction.Lines)
}

func estimatesOf(lines []shareMoneyLine) string {
	parts := make([]string, len(lines))
	for i, line := range lines {
		if line.Expected == nil {
			parts[i] = "-"
			continue
		}
		parts[i] = fmt.Sprintf("%s%s:%s", line.Expected.After, line.Expected.Trade, line.Expected.On)
		if line.Expected.Soon {
			parts[i] += "soon"
		}
	}
	return strings.Join(parts, " ")
}

func (tc *testClient) designerEstimates(caseID int64) []string {
	tc.t.Helper()
	payments := tc.paymentsResponse(caseID)
	estimates := make([]string, len(payments.Milestones))
	for i, milestone := range payments.Milestones {
		estimates[i] = payments.Outlook.Estimates[milestone.ID]
	}
	return estimates
}

func (tc *testClient) hidePaymentOutlook(caseID int64, hidden bool) paymentsResponse {
	tc.t.Helper()
	var payments paymentsResponse
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payment-outlook", caseID), store.PaymentOutlookInput{Hidden: hidden}, http.StatusOK, &payments)
	return payments
}

type outlookFixture struct {
	tc         *testClient
	caseID     int64
	milestones []store.PaymentMilestone
	carpentry  int64
}

func newOutlookCase(t *testing.T) outlookFixture {
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 12, 23, 2, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.costedCase("2026-12-01", "2027-03-10")
	ms := tc.setMilestones(caseID, 100000, 200000, 300000, 300000, 100000)
	carpentry := tc.assign(caseID, store.CrewAssignmentInput{Trade: "木作", StartsOn: "2027-01-10", EndsOn: "2027-01-20"})
	tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", StartsOn: "2027-02-15", EndsOn: "2027-02-20"})
	tc.setTrigger(ms[1].ID, domain.BillingTriggerTradeStart, "木作", http.StatusOK)
	tc.setTrigger(ms[2].ID, domain.BillingTriggerTradeDone, "油漆", http.StatusOK)
	tc.setTrigger(ms[3].ID, domain.BillingTriggerAccepted, "", http.StatusOK)
	tc.setRetention(ms[4].ID, 12, http.StatusOK)
	return outlookFixture{tc: tc, caseID: caseID, milestones: ms, carpentry: carpentry}
}

func TestClientDesignerAndCashFlowShareOneBillingEstimate(t *testing.T) {
	t.Parallel()
	f := newOutlookCase(t)
	want := "quote_confirmed:soon trade_start木作:2027-01-11 trade_done油漆:2027-02-20 accepted:2027-03-10 -"
	if got := f.tc.clientEstimates(f.caseID); got != want {
		t.Fatalf("client sees\n%s\nwant\n%s", got, want)
	}
	if got := f.tc.designerEstimates(f.caseID); !slices.Equal(got, []string{"", "2027-01-11", "2027-02-20", "2027-03-10", ""}) {
		t.Fatalf("designer sees %q", got)
	}
	forecast := []string{}
	for _, item := range cashFlowItemsOf(f.tc.cashFlow("?days=120", http.StatusOK), store.CashFlowMilestone) {
		forecast = append(forecast, item.OriginalOn)
	}
	if !slices.Equal(forecast, []string{"2027-01-11", "2027-02-20", "2027-03-10"}) {
		t.Fatalf("cash flow bills on %q", forecast)
	}

	f.tc.requestPayment(f.milestones[0].ID)
	if line := f.tc.progressView(f.caseID).Progress.Money.Construction.Lines[0]; line.DueOn != "2026-12-30" || line.Expected != nil {
		t.Fatalf("a billed period keeps its deadline: %+v", line)
	}
}

func TestBillingEstimateSkipsDaysNobodyWorks(t *testing.T) {
	t.Parallel()
	f := newOutlookCase(t)
	for _, tt := range []struct {
		name  string
		input store.CrewAssignmentInput
		want  string
	}{
		{"Sunday", store.CrewAssignmentInput{StartsOn: "2027-01-10", EndsOn: "2027-01-20"}, "2027-01-11"},
		{"Sunday with Sunday work", store.CrewAssignmentInput{StartsOn: "2027-01-10", EndsOn: "2027-01-20", SundayWork: true}, "2027-01-10"},
		{"new year's day", store.CrewAssignmentInput{StartsOn: "2027-01-01", EndsOn: "2027-01-20"}, "2027-01-02"},
		{"lunar new year from Thursday to Wednesday", store.CrewAssignmentInput{StartsOn: "2027-02-04", EndsOn: "2027-02-25"}, "2027-02-11"},
		{"last day of the year", store.CrewAssignmentInput{StartsOn: "2026-12-31", EndsOn: "2027-01-20"}, "2026-12-31"},
	} {
		tt.input.Trade = "木作"
		f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", f.carpentry), tt.input, http.StatusOK, nil)
		if got := f.tc.designerEstimates(f.caseID)[1]; got != tt.want {
			t.Errorf("%s: %q, want %q", tt.name, got, tt.want)
		}
	}
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", f.caseID), map[string]any{"name": "林宅", "startOn": "2026-12-01", "finishOn": "2027-03-10", "extraOffDates": []string{"2027-01-11"}}, http.StatusOK, nil)
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", f.carpentry), store.CrewAssignmentInput{Trade: "木作", StartsOn: "2027-01-10", EndsOn: "2027-01-20"}, http.StatusOK, nil)
	if got := f.tc.designerEstimates(f.caseID)[1]; got != "2027-01-12" {
		t.Errorf("Sunday then the case's own off day: %q, want 2027-01-12", got)
	}
}

func TestPeriodsWithoutAUsableDateOnlySayWhatTheyWaitFor(t *testing.T) {
	t.Parallel()
	f := newOutlookCase(t)
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", f.caseID), map[string]any{"name": "林宅", "finishChangeReason": "日期還沒定"}, http.StatusOK, nil)
	if got := f.tc.clientEstimates(f.caseID); got != "quote_confirmed:soon trade_start木作:2027-01-11 trade_done油漆:2027-02-20 accepted: -" {
		t.Fatalf("without planned dates: %s", got)
	}

	*f.tc.clock = time.Date(2027, 2, 21, 2, 0, 0, 0, time.UTC)
	f.tc.login()
	if got := f.tc.clientEstimates(f.caseID); got != "quote_confirmed:soon trade_start木作:soon trade_done油漆: accepted: -" {
		t.Fatalf("the painters are a day late: %s", got)
	}
}

func TestPausedAndAcceptedCasesStopEstimatingWork(t *testing.T) {
	t.Parallel()
	f := newOutlookCase(t)
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", f.caseID), nil, http.StatusOK, nil)
	if got := f.tc.clientEstimates(f.caseID); got != "quote_confirmed:soon trade_start木作: trade_done油漆: accepted: -" {
		t.Fatalf("archived case: %s", got)
	}

	accepted := newOutlookCase(t)
	accepted.tc.setTrigger(accepted.milestones[2].ID, domain.BillingTriggerNone, "", http.StatusOK)
	accepted.tc.acceptCase(accepted.caseID)
	if got := accepted.tc.clientEstimates(accepted.caseID); got != "quote_confirmed:soon trade_start木作: - accepted:soon :2027-12-23" {
		t.Fatalf("accepted case: %s", got)
	}
}

func TestDesignerCanHideTheEstimateForACase(t *testing.T) {
	t.Parallel()
	f := newOutlookCase(t)
	quoteLink := f.tc.quoteLinkOf(f.caseID)
	installments := func() string {
		plan, _ := f.tc.shareInstallmentsOf(quoteLink)
		return estimatesOf(plan.Lines)
	}
	shown := "quote_confirmed:soon trade_start木作:2027-01-11 trade_done油漆:2027-02-20 accepted:2027-03-10 -"
	hidden := "quote_confirmed:soon trade_start木作: trade_done油漆: accepted: -"
	if got := installments(); got != shown {
		t.Fatalf("quote link: %s", got)
	}
	f.tc.anonymous().do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payment-outlook", f.caseID), store.PaymentOutlookInput{Hidden: true}, http.StatusUnauthorized, nil)
	f.tc.do(http.MethodPut, "/api/cases/999999/payment-outlook", store.PaymentOutlookInput{Hidden: true}, http.StatusNotFound, nil)

	if payments := f.tc.hidePaymentOutlook(f.caseID, true); !payments.Outlook.Hidden || payments.Outlook.Estimates[f.milestones[1].ID] != "2027-01-11" {
		t.Fatalf("the designer keeps the estimate: %+v", payments.Outlook)
	}
	if progress, quote := f.tc.clientEstimates(f.caseID), installments(); progress != hidden || quote != hidden {
		t.Fatalf("after hiding: progress %s, quote %s", progress, quote)
	}
	if payments := f.tc.hidePaymentOutlook(f.caseID, false); payments.Outlook.Hidden {
		t.Fatalf("outlook = %+v", payments.Outlook)
	}
	if got := f.tc.clientEstimates(f.caseID); got != shown {
		t.Fatalf("after showing again: %s", got)
	}
}

func (tc *testClient) quoteLinkOf(caseID int64) string {
	tc.t.Helper()
	var quotes []store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusOK, &quotes)
	return quotes[0].ShareToken
}

func TestDesignFeeOnlyTellsWhenItIsAboutToBeBilled(t *testing.T) {
	t.Parallel()
	fees := []store.PaymentMilestone{
		{Name: "設計簽約", Amount: 30000, Status: domain.PaymentPending, Trigger: &store.MilestoneTrigger{Kind: domain.BillingTriggerAgreementSigned, Ready: true}},
		{Name: "平面圖定案", Amount: 40000, Status: domain.PaymentPending},
	}
	planned := store.Case{CaseInput: store.CaseInput{StartOn: "2026-12-01", FinishOn: "2027-03-10"}}
	money := buildShareMoney(shareMoneySources{DesignFees: fees, Case: planned, Today: time.Date(2026, 12, 23, 2, 0, 0, 0, time.UTC)})
	if got := estimatesOf(money.DesignFees.Lines); got != "agreement_signed:soon -" {
		t.Fatalf("design fee timing = %s", got)
	}
}
