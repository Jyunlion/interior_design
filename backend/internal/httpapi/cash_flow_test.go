package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) costedCase(startOn, finishOn string) int64 {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅", "startOn": startOn, "finishOn": finishOn}, http.StatusCreated, &c)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	plumbing := item("水電", "全室配線", "式", 1000, 400000)
	plumbing["unitCost"] = 300000
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{plumbing, item("木作", "系統櫃", "式", 1000, 600000)}}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	return c.ID
}

func (tc *testClient) cashFlow(query string, wantStatus int) store.CashFlow {
	tc.t.Helper()
	var flow store.CashFlow
	tc.do(http.MethodGet, "/api/cash-flow"+query, nil, wantStatus, &flow)
	return flow
}

func (tc *testClient) schedule(caseID int64, trade, startsOn, endsOn string) {
	tc.t.Helper()
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: trade, CrewName: "阿明", StartsOn: startsOn, EndsOn: endsOn}, http.StatusCreated, nil)
}

type cashFlowWeekWant struct {
	start string
	store.CashFlowTotals
}

func TestCashFlowForecastsWeeklyInAndOut(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 11, 30, 2, 0, 0, 0, time.UTC)

	home := tc.costedCase("2026-12-01", "2027-01-30")
	var payments paymentsResponse
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payments", home), paymentsRequest{Milestones: []store.MilestoneInput{
		{Name: "開工", Amount: 300000}, {Name: "中期", Amount: 300000}, {Name: "完工", Amount: 300000}, {Name: "保固金", Amount: 100000},
	}}, http.StatusOK, &payments)
	ms := payments.Milestones
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", ms[0].ID), nil, http.StatusOK, nil)
	tc.addExpense(home, store.ExpenseInput{SpentOn: "2026-11-30", Payee: "阿明", Trade: "水電", Amount: 50000})
	tc.addExpense(home, store.ExpenseInput{SpentOn: "2026-11-29", Payee: "阿明", Trade: " 水電師傅", Amount: 100000, Paid: true, PaidOn: "2026-11-29"})
	tc.schedule(home, "水電", "2026-12-01", "2026-12-03")
	tc.schedule(home, "水電", "2026-12-14", "2026-12-16")
	tc.schedule(home, "水電工程 ", "2027-01-04", "2027-01-09")
	tc.schedule(home, "木作", "2026-12-20", "2026-12-25")
	tc.schedule(home, "水電", "2027-03-01", "2027-03-06")

	undated := tc.caseWithConfirmedQuote(200000)
	tc.setMilestones(undated, 200000)

	retained := tc.caseWithConfirmedQuote(500000)
	retainedMs := tc.setMilestones(retained, 400000, 100000)
	tc.setRetention(retainedMs[1].ID, 1, http.StatusOK)
	tc.acceptCase(retained)

	late := tc.caseWithConfirmedQuote(80000)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", late), map[string]any{"name": "延遲案", "startOn": "2026-11-01", "finishOn": "2026-11-20"}, http.StatusOK, nil)
	tc.setMilestones(late, 40000, 40000)

	archived := tc.caseWithConfirmedQuote(90000)
	archivedMs := tc.setMilestones(archived, 90000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", archivedMs[0].ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", archived), nil, http.StatusOK, nil)

	*tc.clock = time.Date(2026, 12, 5, 3, 0, 0, 0, time.UTC)
	tc.login()
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", ms[1].ID), nil, http.StatusOK, nil)

	*tc.clock = time.Date(2026, 12, 8, 17, 0, 0, 0, time.UTC)
	tc.login()
	flow := tc.cashFlow("", http.StatusOK)

	if flow.Today != "2026-12-09" || flow.Until != "2027-02-06" || flow.Days != 60 {
		t.Fatalf("window = %s..%s (%d days), want Taipei 2026-12-09..2027-02-06", flow.Today, flow.Until, flow.Days)
	}
	if len(flow.Weeks) != 9 || flow.Weeks[0].Start != "2026-12-07" || flow.Weeks[0].End != "2026-12-13" || flow.Weeks[8].Start != "2027-02-01" {
		t.Fatalf("weeks = %+v, want 9 Monday-Sunday weeks from 2026-12-07", flow.Weeks)
	}
	want := store.CashFlowTotals{ConfirmedIn: 700000, EstimatedIn: 980000, ConfirmedOut: 50000, EstimatedOut: 96429}
	if flow.CashFlowTotals != want {
		t.Errorf("totals = %+v, want %+v", flow.CashFlowTotals, want)
	}
	if got := leftOutOf(flow, store.CashIn); !slices.Equal(got, []string{"工程款（保固金） no_warranty_months 100000 ", "1 期還沒收 archived 90000 "}) {
		t.Errorf("left out = %q, want first milestones of signed cases forecast as ready", got)
	}
	wantMissing := []store.MissingCost{
		{CaseID: home, CaseName: "林宅", Trade: "木作"}, {CaseID: undated, CaseName: "追加減測試", Trade: "水電"}, {CaseID: late, CaseName: "延遲案", Trade: "水電"},
	}
	if !slices.Equal(flow.MissingCosts, wantMissing) || len(flow.UndatedOut) != 0 {
		t.Errorf("missing costs = %+v, undated = %+v, want every trade without a cost in ongoing cases", flow.MissingCosts, flow.UndatedOut)
	}

	weeks := map[string]store.CashFlowWeek{}
	for _, week := range flow.Weeks {
		weeks[week.Start] = week
	}
	for _, w := range []cashFlowWeekWant{
		{"2026-12-07", store.CashFlowTotals{ConfirmedIn: 600000, ConfirmedOut: 50000}},
		{"2026-12-14", store.CashFlowTotals{EstimatedIn: 680000, EstimatedOut: 32143}},
		{"2026-12-21", store.CashFlowTotals{}},
		{"2026-12-28", store.CashFlowTotals{ConfirmedIn: 100000}},
		{"2027-01-04", store.CashFlowTotals{EstimatedOut: 64286}},
		{"2027-02-01", store.CashFlowTotals{EstimatedIn: 300000}},
	} {
		if got := weeks[w.start].CashFlowTotals; got != w.CashFlowTotals {
			t.Errorf("week %s totals = %+v, want %+v", w.start, got, w.CashFlowTotals)
		}
	}

	first := weeks["2026-12-07"].Items
	if len(first) != 3 {
		t.Fatalf("first week items = %+v", first)
	}
	if first[0].Kind != store.CashFlowReceivable || first[0].On != "2026-12-09" || first[0].OriginalOn != "2026-12-07" || !first[0].Overdue || first[0].Label != "工程款（開工）" || first[0].MilestoneID != ms[0].ID {
		t.Errorf("overdue receivable = %+v, want it moved to today", first[0])
	}
	if first[1].Kind != store.CashFlowPayable || first[1].Direction != store.CashOut || first[1].On != "2026-12-09" || first[1].Label != "阿明・水電" || first[1].MilestoneID != 0 {
		t.Errorf("unpaid bill = %+v, want it owed today", first[1])
	}
	if first[2].Kind != store.CashFlowReceivable || first[2].On != "2026-12-12" || first[2].Overdue {
		t.Errorf("requested milestone = %+v, want due seven days after the request", first[2])
	}
	crew := weeks["2026-12-14"].Items
	if len(crew) != 5 {
		t.Fatalf("second week items = %+v", crew)
	}
	if crew[0].Kind != store.CashFlowReady || crew[0].OriginalOn != "2026-11-30" || crew[0].On != "2026-12-16" || crew[0].Label != "工程款（第 1 期）" || crew[0].MilestoneID == 0 {
		t.Errorf("signed first milestone = %+v, want it ready from the quote confirmation and paid a week later", crew[0])
	}
	if crew[1].Kind != store.CashFlowMilestone || crew[1].OriginalOn != "2026-11-20" || crew[1].On != "2026-12-16" {
		t.Errorf("late milestone = %+v, want it requested today and paid a week later", crew[1])
	}
	if crewItem := crew[4]; crewItem.Kind != store.CashFlowCrew || !crewItem.Estimated || crewItem.On != "2026-12-16" || crewItem.Label != "水電・阿明" {
		t.Errorf("crew payout = %+v, want the plumbing share at the end of the job", crew)
	}
	last := weeks["2027-02-01"].Items
	if len(last) != 1 || last[0].OriginalOn != "2027-01-30" || last[0].On != "2027-02-06" || last[0].Label != "工程款（完工）" {
		t.Errorf("estimated final milestone = %+v", last)
	}
}

func TestCashFlowValidatesDays(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.cashFlow("", http.StatusUnauthorized)
	tc.login()
	for _, query := range []string{"?days=7", "?days=184", "?days=abc"} {
		tc.cashFlow(query, http.StatusBadRequest)
	}
	flow := tc.cashFlow("?days=14", http.StatusOK)
	if flow.Days != 14 || len(flow.Weeks) < 2 || len(flow.Weeks) > 3 {
		t.Errorf("14-day forecast = %+v", flow)
	}
}
