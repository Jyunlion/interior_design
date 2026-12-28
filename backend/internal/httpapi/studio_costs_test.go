package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) addStudioCost(input store.StudioCostInput) int64 {
	tc.t.Helper()
	var saved store.StudioCosts
	tc.do(http.MethodPost, "/api/studio-costs", input, http.StatusCreated, &saved)
	return saved.SavedID
}

func (tc *testClient) editStudioCost(id int64, input store.StudioCostInput, status int) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/studio-costs/%d", id), input, status, nil)
}

func (tc *testClient) payStudioCost(id int64, month string, amount any) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/studio-costs/%d/months/%s", id, month), map[string]any{"amount": amount}, http.StatusOK, nil)
}

func (tc *testClient) studioCosts() store.StudioCosts {
	tc.t.Helper()
	var listed store.StudioCosts
	tc.do(http.MethodGet, "/api/studio-costs", nil, http.StatusOK, &listed)
	return listed
}

func (tc *testClient) onDay(year int, month time.Month, day int) {
	tc.t.Helper()
	*tc.clock = time.Date(year, month, day, 3, 0, 0, 0, time.UTC)
	tc.login()
}

func monthlyRent(amount int64, day int, from string) store.StudioCostInput {
	return store.StudioCostInput{Name: "房租", Amount: amount, Day: day, EveryMonths: 1, FromMonth: from}
}

func studioCostDays(flow store.CashFlow) (days []string, total int64) {
	for _, week := range flow.Weeks {
		for _, item := range week.Items {
			if item.Kind == store.CashFlowStudioCost {
				days = append(days, item.On+" "+item.Label)
				total += item.Amount
			}
		}
	}
	return days, total
}

func TestStudioCostInputIsChecked(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/studio-costs", nil, http.StatusUnauthorized, nil)
	tc.login()
	valid := monthlyRent(35000, 5, "2026-12")
	for name, change := range map[string]func(*store.StudioCostInput){
		"no name":          func(i *store.StudioCostInput) { i.Name = " " },
		"long name":        func(i *store.StudioCostInput) { i.Name = strings.Repeat("租", 41) },
		"no amount":        func(i *store.StudioCostInput) { i.Amount = 0 },
		"day 32":           func(i *store.StudioCostInput) { i.Day = 32 },
		"every five":       func(i *store.StudioCostInput) { i.EveryMonths = 5 },
		"no start":         func(i *store.StudioCostInput) { i.FromMonth = "" },
		"ends too early":   func(i *store.StudioCostInput) { i.LastMonth = "2026-11" },
		"once with an end": func(i *store.StudioCostInput) { i.EveryMonths, i.LastMonth = 0, "2026-12" },
	} {
		input := valid
		change(&input)
		t.Log(name)
		tc.do(http.MethodPost, "/api/studio-costs", input, http.StatusBadRequest, nil)
	}
	id := tc.addStudioCost(valid)
	once := valid
	once.EveryMonths = 0
	tc.editStudioCost(id, once, http.StatusBadRequest)
	tc.editStudioCost(id+100, valid, http.StatusNotFound)
	tc.do(http.MethodPut, fmt.Sprintf("/api/studio-costs/%d/months/2026-11", id), map[string]any{"amount": 1}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/studio-costs/%d/months/2026-12", id), map[string]any{"amount": -1}, http.StatusBadRequest, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/studio-costs/%d", id+100), nil, http.StatusNotFound, nil)
}

func TestStudioCostsAgreeInEveryPlace(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.onDay(2026, 12, 3)
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.recordPayment(tc.setMilestones(caseID, 100000)[0].ID, 100000, "2026-12-03", "")
	tc.addStudioCost(monthlyRent(35000, 5, "2026-12"))
	tc.addStudioCost(store.StudioCostInput{Name: "助理薪水", Amount: 40000, Day: 31, EveryMonths: 1, FromMonth: "2026-12", LastMonth: "2027-01"})
	tc.addStudioCost(store.StudioCostInput{Name: "買電腦", Amount: 45000, Day: 10, FromMonth: "2026-12"})
	tc.enterCashBalance(500000)

	flow := tc.cashFlow("?days=60", http.StatusOK)
	days, ahead := studioCostDays(flow)
	want := []string{"2026-12-05 房租", "2026-12-10 買電腦", "2026-12-31 助理薪水", "2027-01-05 房租", "2027-01-31 助理薪水"}
	if !slices.Equal(days, want) || ahead != 195000 {
		t.Fatalf("days = %v, total %d", days, ahead)
	}
	if flow.ConfirmedOut != ahead || flow.EstimatedOut != 0 || flow.StudioCostMonthly != 75000 || flow.StudioCostCount != 3 {
		t.Errorf("flow totals = %+v, monthly %d of %d", flow.CashFlowTotals, flow.StudioCostMonthly, flow.StudioCostCount)
	}
	balanceAtEnd := flow.Balance.Now - flow.ConfirmedOut

	for _, day := range []time.Time{
		time.Date(2026, 12, 5, 0, 0, 0, 0, time.UTC), time.Date(2026, 12, 9, 0, 0, 0, 0, time.UTC), time.Date(2026, 12, 31, 0, 0, 0, 0, time.UTC), time.Date(2027, 1, 31, 0, 0, 0, 0, time.UTC),
	} {
		tc.onDay(day.Year(), day.Month(), day.Day())
		now := tc.cashFlow("?days=14", http.StatusOK)
		_, left := studioCostDays(tc.cashFlow(fmt.Sprintf("?days=%d", max(14, 60-int(day.Sub(time.Date(2026, 12, 3, 0, 0, 0, 0, time.UTC)).Hours()/24))), http.StatusOK))
		if day.Month() == time.January {
			left = 0
		}
		if now.Balance.MoneyOut != 500000-now.Balance.Now || now.Balance.MoneyOut+left != ahead {
			t.Errorf("%s: paid %d, still ahead %d, want %d together", day.Format(time.DateOnly), now.Balance.MoneyOut, left, ahead)
		}
	}
	if now := tc.cashFlow("", http.StatusOK).Balance.Now; now != balanceAtEnd {
		t.Errorf("balance = %d, want the %d the picture ended on", now, balanceAtEnd)
	}

	december, january := tc.monthlyReport("2026-12"), tc.monthlyReport("2027-01")
	if december.StudioCostTotal+january.StudioCostTotal != ahead || december.StudioCostTotal != 120000 || len(december.StudioCosts) != 3 {
		t.Errorf("reports: december %d of %d, january %d", december.StudioCostTotal, len(december.StudioCosts), january.StudioCostTotal)
	}
	if december.Net != 100000 || december.AfterStudioCosts != -20000 || december.Spent != 0 || len(december.Payees) != 0 {
		t.Errorf("december = net %d after %d spent %d payees %v", december.Net, december.AfterStudioCosts, december.Spent, december.Payees)
	}
	var year store.AnnualSummary
	tc.do(http.MethodGet, "/api/reports/annual?year=2026", nil, http.StatusOK, &year)
	if year.StudioCosts != december.StudioCostTotal || year.AfterStudioCosts != december.AfterStudioCosts || year.Months[11].StudioCosts != 120000 || year.Net != 100000 {
		t.Errorf("year = %+v", year)
	}
	if ledger := tc.ledgerRows("2026-12"); len(ledger) != 1 {
		t.Errorf("accounting CSV = %v, want only the payment", ledger)
	}
}

func TestEditingAStudioCostLeavesPastMonthsAlone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.onDay(2026, 10, 1)
	id := tc.addStudioCost(monthlyRent(30000, 28, "2026-10"))
	tc.enterCashBalance(200000)
	tc.onDay(2026, 12, 10)
	october, november := tc.monthlyReport("2026-10"), tc.monthlyReport("2026-11")

	tc.editStudioCost(id, monthlyRent(36000, 5, "2026-11"), http.StatusBadRequest)
	if cost := tc.studioCosts().Costs[0]; !cost.KeepsPast || cost.EditFrom != "2026-12" {
		t.Errorf("before this month's rent: %+v", cost)
	}
	tc.onDay(2026, 12, 29)
	if cost := tc.studioCosts().Costs[0]; cost.EditFrom != "2027-01" {
		t.Errorf("after this month's rent: edit from %s", cost.EditFrom)
	}
	tc.editStudioCost(id, monthlyRent(36000, 5, "2027-01"), http.StatusOK)
	tc.expectCashBalance("raising next month's rent", 0, 90000, 110000, 3)
	for _, before := range []store.MonthlyReport{october, november} {
		if after := tc.monthlyReport(before.Month); after.StudioCostTotal != before.StudioCostTotal || after.StudioCosts[0] != before.StudioCosts[0] {
			t.Errorf("%s changed from %+v to %+v", before.Month, before.StudioCosts, after.StudioCosts)
		}
	}

	tc.onDay(2027, 1, 10)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/studio-costs/%d", id), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/studio-costs/%d", id), nil, http.StatusNotFound, nil)
	if listed := tc.studioCosts(); len(listed.Costs) != 0 || listed.MonthlyTotal != 0 {
		t.Errorf("deleted cost still listed: %+v", listed)
	}
	if days, _ := studioCostDays(tc.cashFlow("", http.StatusOK)); len(days) != 0 {
		t.Errorf("deleted cost still ahead: %v", days)
	}
	tc.expectCashBalance("deleting the rent", 0, 126000, 74000, 4)
	if after := tc.monthlyReport("2026-12"); after.StudioCostTotal != 30000 {
		t.Errorf("december after deleting = %d", after.StudioCostTotal)
	}
}

func TestStudioCostAddedTodayCanBeCorrectedAndTakenBack(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.enterOnDay(1, 100000)
	tc.atDay(20)
	id := tc.addStudioCost(monthlyRent(3500, 5, "2026-11"))
	tc.editStudioCost(id, monthlyRent(35000, 5, "2026-12"), http.StatusOK)
	tc.expectCashBalance("corrected at once", 0, 35000, 65000, 1)
	if report := tc.monthlyReport("2026-11"); report.StudioCostTotal != 0 {
		t.Errorf("november = %d", report.StudioCostTotal)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/studio-costs/%d", id), nil, http.StatusOK, nil)
	tc.expectCashBalance("taken back", 0, 0, 100000, 0)
}

func (tc *testClient) enterOnDay(day int, amount int64) {
	tc.t.Helper()
	tc.atDay(day)
	tc.enterCashBalance(amount)
}

func TestOneMonthOfAStudioCostCanDiffer(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.enterOnDay(1, 100000)
	id := tc.addStudioCost(monthlyRent(35000, 5, "2026-12"))
	tc.payStudioCost(id, "2027-01", 20000)
	if _, ahead := studioCostDays(tc.cashFlow("?days=60", http.StatusOK)); ahead != 55000 {
		t.Errorf("ahead = %d", ahead)
	}
	tc.atDay(6)
	tc.expectCashBalance("paid as usual", 0, 35000, 65000, 1)
	tc.payStudioCost(id, "2026-12", 0)
	balance := tc.expectCashBalance("not paid this month", 0, 0, 100000, 1)
	if move := balance.Moves[0]; move.StudioCost == nil || move.StudioCost.UsualAmount != 35000 || move.StudioCost.Month != "2026-12" {
		t.Errorf("move = %+v", move)
	}
	if report := tc.monthlyReport("2026-12"); report.StudioCostTotal != 0 || len(report.StudioCosts) != 0 {
		t.Errorf("report = %+v", report.StudioCosts)
	}
	tc.payStudioCost(id, "2026-12", nil)
	tc.expectCashBalance("back to the usual amount", 0, 35000, 65000, 1)
}

func TestStudioCostDueOnTheDayTheBalanceIsEntered(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.atDay(5)
	tc.addStudioCost(monthlyRent(35000, 5, "2026-12"))
	balance := tc.enterCashBalance(80000)
	if balance.Now != 80000 || len(balance.StudioCostsIncluded) != 1 || balance.StudioCostsIncluded[0].Name != "房租" {
		t.Errorf("entered on rent day = %+v", balance)
	}
	tc.addStudioCost(store.StudioCostInput{Name: "名片", Amount: 2000, Day: 5, FromMonth: "2026-12"})
	tc.expectCashBalance("a purchase recorded later that day", 0, 2000, 78000, 1)
	tc.atDay(6)
	tc.expectCashBalance("the next day", 0, 2000, 78000, 1)
}
