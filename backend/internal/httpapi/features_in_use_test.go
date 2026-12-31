package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) featuresInUse() store.FeaturesInUse {
	tc.t.Helper()
	var used store.FeaturesInUse
	tc.do(http.MethodGet, "/api/features-in-use", nil, http.StatusOK, &used)
	return used
}

func TestFeaturesCountAsUsedOnceARealCaseGivesThemData(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/features-in-use", nil, http.StatusUnauthorized, nil)
	tc.login()
	tc.createSample()
	caseID := tc.newCase("信義區老屋翻新")
	if used := tc.featuresInUse(); used != (store.FeaturesInUse{}) {
		t.Fatalf("an empty case and the sample already count as use: %+v", used)
	}

	expense := store.ExpenseInput{SpentOn: "2026-11-10", Payee: "冠軍建材", Amount: 8000}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", caseID), expense, http.StatusCreated, nil)
	want := store.FeaturesInUse{Vendors: true, CashFlow: true, YearGoal: true, YearSummary: true}
	if used := tc.featuresInUse(); used != want {
		t.Fatalf("after an unpaid expense = %+v, want %+v", used, want)
	}

	expense.Paid, expense.PaidOn = true, "2026-11-12"
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", caseID), expense, http.StatusCreated, nil)
	want.Payees = true
	if used := tc.featuresInUse(); used != want {
		t.Fatalf("after a paid expense = %+v, want %+v", used, want)
	}
}

func TestFeaturesCountAsUsedOnceTheirOwnSettingIsFilled(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.do(http.MethodPut, "/api/year-goal", map[string]any{"amount": 1200000}, http.StatusOK, nil)
	tc.do(http.MethodPut, "/api/todo-templates", map[string]any{"templates": []map[string]any{{"name": "開工前", "items": []string{"申請裝修許可"}}}}, http.StatusOK, nil)
	want := store.FeaturesInUse{YearGoal: true, TodoTemplates: true}
	if used := tc.featuresInUse(); used != want {
		t.Fatalf("after a goal and own templates = %+v, want %+v", used, want)
	}
	tc.do(http.MethodPost, "/api/studio-costs", store.StudioCostInput{Name: "房租", Amount: 20000, Day: 5, EveryMonths: 1, FromMonth: "2026-12"}, http.StatusCreated, nil)
	if used := tc.featuresInUse(); !used.StudioCosts || !used.CashFlow || !used.YearSummary || used.Payees {
		t.Fatalf("after a studio cost = %+v", used)
	}
}
