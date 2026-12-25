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

func (tc *testClient) setTrigger(id int64, kind domain.BillingTriggerKind, trade string, status int) store.PaymentMilestone {
	tc.t.Helper()
	var milestone store.PaymentMilestone
	tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/trigger", id), store.MilestoneTriggerInput{Kind: kind, Trade: trade}, status, &milestone)
	return milestone
}

func (tc *testClient) scheduleTrade(caseID int64, trade, startsOn string) int64 {
	tc.t.Helper()
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: trade, StartsOn: startsOn}, http.StatusCreated, &assignment)
	return assignment.ID
}

func (tc *testClient) reportCrewDone(assignmentID int64) {
	tc.t.Helper()
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignmentID), nil, http.StatusOK, &link)
	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/done", map[string]any{"name": "阿明", "photoIds": []int64{}}, http.StatusOK, nil)
}

func (tc *testClient) paymentsResponse(caseID int64) paymentsResponse {
	tc.t.Helper()
	var payments paymentsResponse
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", caseID), nil, http.StatusOK, &payments)
	return payments
}

func (tc *testClient) confirmCrewDone(assignmentID int64) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", assignmentID), store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, nil)
}

func TestMilestoneBecomesReadyWhenEveryAssignmentOfItsTradeIsDone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(1000000)
	ms := tc.setMilestones(caseID, 300000, 300000, 300000, 100000)
	firstCarpentry := tc.scheduleTrade(caseID, "木作", "2026-12-02")
	secondCarpentry := tc.scheduleTrade(caseID, "木作", "2026-12-08")
	tc.scheduleTrade(caseID, "水電", "2026-12-01")

	if trades := tc.paymentsResponse(caseID).TriggerTrades; strings.Join(trades, ",") != "水電,木作" {
		t.Fatalf("trigger trades = %v, want 水電,木作", trades)
	}
	set := tc.setTrigger(ms[1].ID, domain.BillingTriggerTradeDone, " 木作 ", http.StatusOK)
	if set.Trigger == nil || set.Trigger.Kind != domain.BillingTriggerTradeDone || set.Trigger.Trade != "木作" || set.Trigger.Ready {
		t.Fatalf("trigger after set: %+v", set.Trigger)
	}
	ms = tc.setMilestones(caseID, 300000, 300000, 300000, 100000)
	payments := tc.milestones(caseID)
	if payments[0].Trigger == nil || payments[0].Trigger.Kind != domain.BillingTriggerQuoteConfirmed || payments[1].Trigger == nil || payments[1].Trigger.Trade != "木作" {
		t.Fatalf("trigger after replacing the plan: %+v / %+v", payments[0].Trigger, payments[1].Trigger)
	}
	tc.requestPayment(ms[0].ID)

	*tc.clock = time.Date(2026, 12, 3, 2, 0, 0, 0, time.UTC)
	tc.reportCrewDone(firstCarpentry)
	if summary := tc.caseSummary(caseID); summary.BillingReady != 0 {
		t.Fatalf("ready with one carpentry crew still working: %+v", summary)
	}
	*tc.clock = time.Date(2026, 12, 9, 17, 0, 0, 0, time.UTC)
	tc.reportCrewDone(secondCarpentry)
	tc.confirmCrewDone(firstCarpentry)
	if waiting := tc.milestones(caseID)[1].Trigger; waiting.Ready || !waiting.Reported || tc.caseSummary(caseID).BillingReady != 0 {
		t.Fatalf("reported but not confirmed carpentry must not bill: %+v", waiting)
	}
	tc.confirmCrewDone(secondCarpentry)
	if summary := tc.caseSummary(caseID); summary.BillingReady != 1 {
		t.Fatalf("billing ready = %d, want 1", summary.BillingReady)
	}
	ready := tc.milestones(caseID)[1].Trigger
	if ready == nil || !ready.Ready || ready.Reported || ready.MetOn != "2026-12-10" {
		t.Fatalf("ready trigger: %+v", ready)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", ms[1].ID), nil, http.StatusOK, nil)
	if summary := tc.caseSummary(caseID); summary.BillingReady != 0 {
		t.Fatalf("requested milestone still ready: %+v", summary)
	}
	if after := tc.milestones(caseID)[1].Trigger; after == nil || after.Ready || after.MetOn != "2026-12-10" {
		t.Fatalf("trigger after request: %+v", after)
	}
	tc.setTrigger(ms[1].ID, domain.BillingTriggerNone, "", http.StatusConflict)
}

func TestAcceptanceTriggerAndRetentionStayApart(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(1000000)
	ms := tc.setMilestones(caseID, 850000, 100000, 50000)
	tc.requestPayment(ms[0].ID)

	tc.setTrigger(ms[1].ID, domain.BillingTriggerAccepted, "木作", http.StatusOK)
	tc.setTrigger(ms[2].ID, domain.BillingTriggerAccepted, "", http.StatusOK)
	tc.setRetention(ms[2].ID, 12, http.StatusOK)
	payments := tc.milestones(caseID)
	if payments[1].Trigger == nil || payments[1].Trigger.Trade != "" || payments[2].Trigger != nil {
		t.Fatalf("triggers: %+v / %+v", payments[1].Trigger, payments[2].Trigger)
	}
	tc.setTrigger(ms[2].ID, domain.BillingTriggerAccepted, "", http.StatusBadRequest)
	tc.setTrigger(ms[2].ID, domain.BillingTriggerNone, "", http.StatusOK)

	tc.acceptCase(caseID)
	if summary := tc.caseSummary(caseID); summary.BillingReady != 1 || summary.RetentionDue != 0 {
		t.Fatalf("summary after acceptance: %+v", summary)
	}
	if ready := tc.milestones(caseID)[1].Trigger; !ready.Ready || ready.MetOn != "2026-12-01" {
		t.Fatalf("acceptance trigger: %+v", ready)
	}
	tc.setTrigger(ms[1].ID, domain.BillingTriggerNone, "", http.StatusOK)
	if summary := tc.caseSummary(caseID); summary.BillingReady != 0 {
		t.Fatalf("cleared trigger still ready: %+v", summary)
	}
}

func TestBillingTriggerNeverReachesShareLinks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	ms := tc.setMilestones(caseID, 50000, 50000)
	requested := tc.requestPayment(ms[0].ID)
	tc.setTrigger(ms[1].ID, domain.BillingTriggerAccepted, "", http.StatusOK)
	tc.acceptCase(caseID)
	if summary := tc.caseSummary(caseID); summary.BillingReady != 1 {
		t.Fatalf("billing ready = %d, want 1", summary.BillingReady)
	}
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	money, _ := tc.progressMoney(progress.Token)
	if expected := money.Construction.Lines[1].Expected; expected == nil || expected.After != domain.BillingTriggerAccepted || !expected.Soon {
		t.Fatalf("client expected timing: %+v", expected)
	}
	client := tc.anonymous()
	for _, token := range []string{progress.Token, requested.ShareToken} {
		_, body := client.fetch("/api/share/" + token)
		for _, hidden := range []string{"trigger", "billingReady"} {
			if strings.Contains(string(body), hidden) {
				t.Fatalf("share %s leaks %q: %s", token, hidden, body)
			}
		}
	}
}

func TestBillingTriggerValidation(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	ms := tc.setMilestones(caseID, 100000)
	tc.scheduleTrade(caseID, "木作", "2026-12-02")
	path := fmt.Sprintf("/api/payments/%d/trigger", ms[0].ID)

	tc.setTrigger(ms[0].ID, "someday", "", http.StatusBadRequest)
	tc.setTrigger(ms[0].ID, domain.BillingTriggerTradeDone, " ", http.StatusBadRequest)
	tc.setTrigger(ms[0].ID, domain.BillingTriggerTradeDone, "油漆", http.StatusBadRequest)
	tc.do(http.MethodPut, path, map[string]any{"kind": "accepted", "amount": 1}, http.StatusBadRequest, nil)
	tc.setTrigger(999999, domain.BillingTriggerAccepted, "", http.StatusNotFound)

	var fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), store.MilestoneInput{Name: "設計費", Amount: 30000}, http.StatusCreated, &fee)
	tc.setTrigger(fee.ID, domain.BillingTriggerAccepted, "", http.StatusBadRequest)

	tc.anonymous().do(http.MethodPut, path, store.MilestoneTriggerInput{Kind: domain.BillingTriggerAccepted}, http.StatusUnauthorized, nil)
	if set := tc.setTrigger(ms[0].ID, domain.BillingTriggerTradeDone, "木作", http.StatusOK); set.Trigger == nil || set.Trigger.Ready {
		t.Fatalf("trade trigger before any report: %+v", set.Trigger)
	}
}

func cashFlowItemsOf(flow store.CashFlow, kind store.CashFlowKind) []store.CashFlowItem {
	items := []store.CashFlowItem{}
	for _, week := range flow.Weeks {
		for _, item := range week.Items {
			if item.Kind == kind {
				items = append(items, item)
			}
		}
	}
	return items
}

func TestReadyMilestonesReachMoneyPageCalendarAndCashFlow(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.costedCase("2026-12-07", "2027-01-31")
	ms := tc.setMilestones(caseID, 300000, 300000, 300000, 100000)
	tc.scheduleTrade(caseID, "木作", "2026-12-14")
	tc.setTrigger(ms[0].ID, domain.BillingTriggerTradeStart, "木作", http.StatusOK)
	tc.setTrigger(ms[1].ID, domain.BillingTriggerAccepted, "", http.StatusOK)
	tc.setTrigger(ms[2].ID, domain.BillingTriggerTradeDone, "木作", http.StatusOK)
	feed := calendarPath(tc.calendarFeedToken(http.MethodPost))
	calendar := tc.anonymous()
	if _, body := calendar.getCalendar(feed, "", http.StatusOK); strings.Contains(body, "可以請款") {
		t.Fatalf("calendar lists a milestone before its condition is met: %s", body)
	}

	tc.acceptCase(caseID)
	overview := tc.receivables()
	if len(overview.BillingReady) != 1 {
		t.Fatalf("billing ready = %+v, want only the accepted milestone", overview.BillingReady)
	}
	if got := overview.BillingReady[0]; got.MilestoneID != ms[1].ID || got.CaseID != caseID || got.CaseName != "林宅" ||
		got.Name != "工程款（第 2 期）" || got.Amount != 300000 || got.MetOn != "2026-12-01" || got.TriggerKind != domain.BillingTriggerAccepted {
		t.Fatalf("billing ready entry = %+v", got)
	}
	_, body := calendar.getCalendar(feed, "", http.StatusOK)
	for _, want := range []string{
		fmt.Sprintf("UID:payment-%d-ready@interior-design", ms[1].ID),
		"SUMMARY:可以請款｜林宅 工程款（第 2 期） NT$300\\,000",
		"DTSTART;VALUE=DATE:20261201",
		"業主驗收完成",
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("calendar missing %q:\n%s", want, body)
		}
	}
	flow := tc.cashFlow("", http.StatusOK)
	ready := cashFlowItemsOf(flow, store.CashFlowReady)
	if len(ready) != 1 || ready[0].On != "2026-12-08" || ready[0].OriginalOn != "2026-12-01" || !ready[0].Estimated || ready[0].Amount != 300000 {
		t.Fatalf("ready cash flow items = %+v", ready)
	}
	estimated := cashFlowItemsOf(flow, store.CashFlowMilestone)
	if len(estimated) != 2 || estimated[0].OriginalOn != "2026-12-14" || estimated[1].Label != "工程款（第 3 期）" || estimated[1].OriginalOn != "2026-12-14" || !slices.Equal(leftOutOf(flow, store.CashIn), []string{"工程款（第 4 期） after_window 100000 2027-02-07"}) {
		t.Fatalf("other milestones = %+v, left out %+v", estimated, flow.NotIncluded)
	}

	tc.requestPayment(ms[1].ID)
	if overview := tc.receivables(); len(overview.BillingReady) != 0 {
		t.Fatalf("requested milestone still ready: %+v", overview.BillingReady)
	}
	if _, body := calendar.getCalendar(feed, "", http.StatusOK); strings.Contains(body, "可以請款") {
		t.Fatalf("calendar still lists a requested milestone: %s", body)
	}
	if ready := cashFlowItemsOf(tc.cashFlow("", http.StatusOK), store.CashFlowReady); len(ready) != 0 {
		t.Fatalf("requested milestone still forecast as ready: %+v", ready)
	}
}

func TestTradeDoneReadyMilestoneAppearsInCalendarOnTheLastReport(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(600000)
	ms := tc.setMilestones(caseID, 300000, 300000)
	carpentry := tc.scheduleTrade(caseID, "木作", "2026-12-02")
	tc.setTrigger(ms[1].ID, domain.BillingTriggerTradeDone, "木作", http.StatusOK)
	feed := calendarPath(tc.calendarFeedToken(http.MethodPost))
	calendar := tc.anonymous()
	calendar.getCalendar(feed, "", http.StatusOK)

	*tc.clock = time.Date(2026, 12, 9, 17, 0, 0, 0, time.UTC)
	tc.reportCrewDone(carpentry)
	if _, body := calendar.getCalendar(feed, "", http.StatusOK); strings.Contains(body, "工程款（第 2 期） NT$300\\,000") {
		t.Fatalf("calendar bills carpentry before the designer confirmed it:\n%s", body)
	}
	tc.confirmCrewDone(carpentry)
	_, body := calendar.getCalendar(feed, "", http.StatusOK)
	for _, want := range []string{"SUMMARY:可以請款｜追加減測試 工程款（第 2 期） NT$300\\,000", "DTSTART;VALUE=DATE:20261210", "「木作」已全部確認完工"} {
		if !strings.Contains(body, want) {
			t.Fatalf("calendar missing %q:\n%s", want, body)
		}
	}
	flow := tc.cashFlow("", http.StatusOK)
	ready := cashFlowItemsOf(flow, store.CashFlowReady)
	if len(ready) != 2 || ready[0].Label != "工程款（第 1 期）" || ready[0].OriginalOn != "2026-12-01" ||
		ready[1].Label != "工程款（第 2 期）" || ready[1].On != "2026-12-17" || ready[1].OriginalOn != "2026-12-10" {
		t.Fatalf("ready cash flow items = %+v, want the signed first milestone and the carpentry one", ready)
	}
	if len(flow.NotIncluded) != 0 {
		t.Fatalf("left out = %+v, want none once both milestones are ready", flow.NotIncluded)
	}
}

func TestTradeStartMilestoneBecomesReadyOnTheFirstCrewStartDate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(600000)
	ms := tc.setMilestones(caseID, 300000, 300000)
	tc.requestPayment(ms[0].ID)
	tc.scheduleTrade(caseID, "木作", "2026-12-20")
	tc.scheduleTrade(caseID, "木作", "2026-12-08")
	tc.setTrigger(ms[1].ID, domain.BillingTriggerTradeStart, "油漆", http.StatusBadRequest)
	set := tc.setTrigger(ms[1].ID, domain.BillingTriggerTradeStart, " 木作 ", http.StatusOK)
	if set.Trigger == nil || set.Trigger.Kind != domain.BillingTriggerTradeStart || set.Trigger.Trade != "木作" || set.Trigger.Ready || set.Trigger.MetOn != "" {
		t.Fatalf("trigger before the crew starts: %+v", set.Trigger)
	}
	feed := calendarPath(tc.calendarFeedToken(http.MethodPost))
	calendar := tc.anonymous()
	if overview := tc.receivables(); len(overview.BillingReady) != 0 {
		t.Fatalf("billing ready before start = %+v", overview.BillingReady)
	}

	*tc.clock = time.Date(2026, 12, 7, 16, 30, 0, 0, time.UTC)
	payments := tc.milestones(caseID)
	if trigger := payments[1].Trigger; trigger == nil || !trigger.Ready || trigger.MetOn != "2026-12-08" {
		t.Fatalf("trigger on the start day = %+v", trigger)
	}
	overview := tc.receivables()
	if len(overview.BillingReady) != 1 || overview.BillingReady[0].TriggerKind != domain.BillingTriggerTradeStart ||
		overview.BillingReady[0].Trade != "木作" || overview.BillingReady[0].MetOn != "2026-12-08" {
		t.Fatalf("billing ready = %+v", overview.BillingReady)
	}
	_, body := calendar.getCalendar(feed, "", http.StatusOK)
	for _, want := range []string{"DTSTART;VALUE=DATE:20261208", "「木作」師傅已進場"} {
		if !strings.Contains(body, want) {
			t.Fatalf("calendar missing %q:\n%s", want, body)
		}
	}
	if ready := cashFlowItemsOf(tc.cashFlow("", http.StatusOK), store.CashFlowReady); len(ready) != 1 || ready[0].OriginalOn != "2026-12-08" {
		t.Fatalf("ready cash flow items = %+v", ready)
	}
}

func TestFirstMilestoneBecomesReadyOnceTheQuoteIsConfirmed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("簽約款")
	draft := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 600000))
	ms := tc.setMilestones(caseID, 200000, 300000, 100000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", draft.ID), nil, http.StatusOK, &draft)
	if trigger := tc.milestones(caseID)[0].Trigger; trigger == nil || trigger.Kind != domain.BillingTriggerQuoteConfirmed || trigger.Ready {
		t.Fatalf("first milestone trigger before signing = %+v", trigger)
	}
	if trigger := tc.milestones(caseID)[1].Trigger; trigger != nil {
		t.Fatalf("later milestone got an implied trigger: %+v", trigger)
	}
	if overview := tc.receivables(); len(overview.BillingReady) != 0 {
		t.Fatalf("billing ready before signing = %+v", overview.BillingReady)
	}
	tc.setTrigger(ms[0].ID, domain.BillingTriggerQuoteConfirmed, "", http.StatusBadRequest)

	*tc.clock = time.Date(2026, 12, 3, 17, 0, 0, 0, time.UTC)
	tc.anonymous().do(http.MethodPost, "/api/share/"+draft.ShareToken+"/confirm", map[string]string{"name": "陳先生"}, http.StatusOK, nil)
	overview := tc.receivables()
	if len(overview.BillingReady) != 1 {
		t.Fatalf("billing ready after signing = %+v", overview.BillingReady)
	}
	if got := overview.BillingReady[0]; got.MilestoneID != ms[0].ID || got.TriggerKind != domain.BillingTriggerQuoteConfirmed || got.MetOn != "2026-12-04" || got.Amount != 200000 {
		t.Fatalf("billing ready entry = %+v", got)
	}
	if summary := tc.caseSummary(caseID); summary.BillingReady != 1 {
		t.Fatalf("case summary billing ready = %d, want 1", summary.BillingReady)
	}
	feed := calendarPath(tc.calendarFeedToken(http.MethodPost))
	if _, body := tc.anonymous().getCalendar(feed, "", http.StatusOK); !strings.Contains(body, "業主已確認報價") {
		t.Fatalf("calendar misses the signed first milestone:\n%s", body)
	}

	tc.setTrigger(ms[0].ID, domain.BillingTriggerAccepted, "", http.StatusOK)
	if overview := tc.receivables(); len(overview.BillingReady) != 0 {
		t.Fatalf("explicit trigger should replace the implied one: %+v", overview.BillingReady)
	}
	tc.setTrigger(ms[0].ID, domain.BillingTriggerNone, "", http.StatusOK)
	if overview := tc.receivables(); len(overview.BillingReady) != 1 {
		t.Fatalf("clearing the trigger should restore the implied one: %+v", overview.BillingReady)
	}

	tc.requestPayment(ms[0].ID)
	if overview := tc.receivables(); len(overview.BillingReady) != 0 {
		t.Fatalf("billing ready after requesting the first milestone = %+v", overview.BillingReady)
	}
	if trigger := tc.milestones(caseID)[1].Trigger; trigger != nil {
		t.Fatalf("second milestone got the implied trigger after billing started: %+v", trigger)
	}
}

func TestMilestoneTradeTriggerMatchesTradeWrittenDifferently(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(1000000)
	ms := tc.setMilestones(caseID, 300000, 300000, 400000)
	plumbing := tc.scheduleTrade(caseID, "水電工程", "2026-12-02")
	rewiring := tc.scheduleTrade(caseID, "水電師傅", "2026-12-04")
	tc.scheduleTrade(caseID, "電工", "2026-12-05")

	if trades := tc.paymentsResponse(caseID).TriggerTrades; strings.Join(trades, ",") != "水電工程,電工" {
		t.Fatalf("trigger trades = %v, want 水電工程,電工", trades)
	}
	tc.setTrigger(ms[1].ID, domain.BillingTriggerTradeDone, "水電", http.StatusOK)
	tc.setTrigger(ms[2].ID, domain.BillingTriggerTradeDone, "油漆", http.StatusBadRequest)
	tc.requestPayment(ms[0].ID)

	*tc.clock = time.Date(2026, 12, 3, 2, 0, 0, 0, time.UTC)
	tc.reportCrewDone(plumbing)
	if summary := tc.caseSummary(caseID); summary.BillingReady != 0 {
		t.Fatalf("ready with one plumbing crew still working: %+v", summary)
	}
	*tc.clock = time.Date(2026, 12, 5, 2, 0, 0, 0, time.UTC)
	tc.reportCrewDone(rewiring)
	tc.confirmCrewDone(plumbing)
	tc.confirmCrewDone(rewiring)
	ready := tc.milestones(caseID)[1].Trigger
	if ready == nil || !ready.Ready || ready.MetOn != "2026-12-05" {
		t.Fatalf("trigger after both plumbing crews: %+v", ready)
	}
}

func TestUnmetTriggerTellsWhenItIsScheduled(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(90000)
	ms := tc.setMilestones(caseID, 30000, 30000, 30000)
	assignment := tc.scheduleTrade(caseID, "油漆", "2027-01-10")
	tc.setTrigger(ms[0].ID, domain.BillingTriggerTradeStart, "油漆", http.StatusOK)
	tc.setTrigger(ms[1].ID, domain.BillingTriggerTradeDone, "油漆", http.StatusOK)
	tc.setTrigger(ms[2].ID, domain.BillingTriggerAccepted, "", http.StatusOK)
	expected := func() string {
		dates := []string{}
		for _, m := range tc.milestones(caseID) {
			dates = append(dates, fmt.Sprintf("%t:%s", m.Trigger.Ready, m.Trigger.ExpectedOn))
		}
		return strings.Join(dates, " ")
	}
	if got := expected(); got != "false:2027-01-10 false:2027-01-10 false:" {
		t.Fatalf("expected dates = %s", got)
	}
	tc.reportCrewDone(assignment)
	if got := expected(); got != "false:2027-01-10 false:2026-12-01 false:" {
		t.Fatalf("after painting is only reported = %s", got)
	}
	tc.confirmCrewDone(assignment)
	if got := expected(); got != "false:2027-01-10 true: false:" {
		t.Fatalf("after painting is done = %s", got)
	}
}
