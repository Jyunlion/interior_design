package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) yearGoal() store.YearGoal {
	tc.t.Helper()
	var year store.YearGoal
	tc.do(http.MethodGet, "/api/year-goal", nil, http.StatusOK, &year)
	return year
}

func (tc *testClient) finishesOn(caseID int64, name, finishOn string) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), store.CaseInput{Name: name, FinishOn: finishOn}, http.StatusOK, nil)
}

func (tc *testClient) askedDesignFee(caseID, amount int64) store.PaymentMilestone {
	tc.t.Helper()
	var fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "設計費", "amount": amount}, http.StatusCreated, &fee)
	tc.requestPayment(fee.ID)
	return fee
}

func TestYearGoalAgreesWithTheReports(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.onDay(2025, time.December, 30)
	lastYear := tc.finishedTiling(35000)
	tc.addStudioCost(monthlyRent(30000, 5, "2025-12"))

	tc.onDay(2026, time.November, 10)
	done := tc.finishedTiling(34000)
	open := tc.taxedCase(tilesByArea(3000))
	tc.finishesOn(open, "年底完工", "2026-12-20")
	next := tc.taxedCase(tilesByArea(2000))
	tc.finishesOn(next, "跨年的案子", "2026-12-31")
	tc.schedule(next, "木作", "2026-12-28", "2027-01-15")
	undated := tc.taxedCase(tilesByArea(2000))
	unrecorded := tc.taxedCase(tilesByArea(3000))
	tc.acceptCase(unrecorded)
	paid := tc.askedDesignFee(open, 80000)
	tc.recordPayment(paid.ID, 80000, "2026-11-10", "")
	tc.askedDesignFee(next, 50000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", undated), map[string]any{"name": "設計費", "amount": 20000}, http.StatusCreated, nil)

	year := tc.yearGoal()
	if len(year.Done) != 2 || year.Done[0].CaseID != done || year.Done[0].CostsIncomplete || year.Done[0].Profit != tc.lookbackOf(done).Report.Profit || year.Done[0].Profit != 16000 {
		t.Errorf("done = %+v, want the profit of the lookback", year.Done)
	}
	if waiting := year.Done[1]; waiting.CaseID != unrecorded || waiting.Profit != 20000 || !waiting.CostsIncomplete {
		t.Errorf("without any expense = %+v, want about the quoted margin", waiting)
	}
	for i, accepted := range tc.monthlyReport("2026-11").AcceptedCases {
		if accepted.CaseID != year.Done[i].CaseID || accepted.ContractTotal-accepted.ContractTax-accepted.FinishedCost != year.Done[i].Profit || accepted.CostsIncomplete != year.Done[i].CostsIncomplete {
			t.Errorf("the monthly report has %+v, the year %+v", accepted, year.Done[i])
		}
	}
	if len(year.InHand) != 1 || year.InHand[0].CaseID != open || year.InHand[0].Profit != tc.profitOf(open).Profit || year.InHand[0].On != "2026-12-20" {
		t.Errorf("in hand = %+v, want the expected profit of the case", year.InHand)
	}
	if len(year.NextYear) != 1 || year.NextYear[0].CaseID != next || year.NextYear[0].On != "2027-01-15" {
		t.Errorf("next year = %+v, want the case whose last visit is in January", year.NextYear)
	}
	reasons := map[int64]domain.YearCaseUnsure{}
	for _, unsure := range year.Unsure {
		reasons[unsure.CaseID] = unsure.Unsure
	}
	if len(reasons) != 1 || reasons[undated] != domain.YearCaseNoFinish {
		t.Errorf("unsure = %+v", year.Unsure)
	}
	if year.DesignFees != (store.YearDesignFees{Received: 80000, Asked: 50000, Unasked: 20000}) {
		t.Errorf("design fees = %+v", year.DesignFees)
	}
	var annual store.AnnualSummary
	tc.do(http.MethodGet, "/api/reports/annual?year=2026", nil, http.StatusOK, &annual)
	if year.StudioCostsPaid != annual.StudioCosts || year.StudioCostsPaid != 330000 || year.StudioCostsAhead != 30000 {
		t.Errorf("studio costs = %d paid, %d ahead, the annual summary has %d", year.StudioCostsPaid, year.StudioCostsAhead, annual.StudioCosts)
	}
	if year.Earned != 16000+20000+80000-330000 || year.ByYearEnd != year.Earned+20000+50000-30000 {
		t.Errorf("earned %d, by the end of the year %d", year.Earned, year.ByYearEnd)
	}
	if year.Usual != (domain.UsualCase{Profit: 15500, Cases: 2, Finished: true}) {
		t.Errorf("usual = %+v, want the middle of %d and %d", year.Usual, lastYear, done)
	}
	if len(year.UsualFrom) != 2 || year.UsualFrom[0].CaseID != done || year.UsualFrom[1].CaseID != lastYear {
		t.Errorf("usual from = %+v, want %d and %d by name", year.UsualFrom, done, lastYear)
	}
	if year.Year != "2026" || year.NewCaseWeeks != domain.UsualCaseWeeks || year.NewCaseFinishOn != "2027-02-01" {
		t.Errorf("a new case = %s, %d weeks to %s", year.Year, year.NewCaseWeeks, year.NewCaseFinishOn)
	}

	tc.onDay(2027, time.January, 1)
	if turned := tc.yearGoal(); len(turned.Done) != 0 || len(turned.InHand) != 2 || turned.DesignFees.Received != 0 || turned.StudioCostsPaid != 0 {
		t.Errorf("on New Year's Day = %+v", turned)
	}
}

func TestYearGoalIsOptionalAndStaysUntilChanged(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/year-goal", nil, http.StatusUnauthorized, nil)
	tc.anonymous().do(http.MethodPut, "/api/year-goal", map[string]any{"amount": 1}, http.StatusUnauthorized, nil)
	tc.login()
	if year := tc.yearGoal(); year.Goal != 0 || year.Earned != 0 || year.ByYearEnd != 0 || year.Usual.Cases != 0 {
		t.Errorf("a new studio = %+v", year)
	}
	for _, amount := range []any{-1, 1_000_000_001, 1.5, "很多"} {
		tc.do(http.MethodPut, "/api/year-goal", map[string]any{"amount": amount}, http.StatusBadRequest, nil)
	}
	var saved store.YearGoal
	tc.do(http.MethodPut, "/api/year-goal", map[string]any{"amount": 1200000}, http.StatusOK, &saved)
	tc.do(http.MethodPut, "/api/studio", map[string]any{"name": "林設計"}, http.StatusOK, nil)
	if year := tc.yearGoal(); saved.Goal != 1200000 || year.Goal != 1200000 {
		t.Errorf("goal = %d, after saving the studio %d", saved.Goal, year.Goal)
	}
	tc.do(http.MethodPut, "/api/year-goal", map[string]any{"amount": 0}, http.StatusOK, &saved)
	if saved.Goal != 0 {
		t.Errorf("goal = %d after clearing it", saved.Goal)
	}
}
