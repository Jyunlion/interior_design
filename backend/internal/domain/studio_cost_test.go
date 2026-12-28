package domain

import (
	"slices"
	"testing"
	"time"
)

func dueDays(plan StudioCostPlan, from, to time.Time) []string {
	days := []string{}
	for _, due := range plan.DueBetween(from, to) {
		days = append(days, due.On)
	}
	return days
}

func TestStudioCostFallsOnItsDay(t *testing.T) {
	t.Parallel()
	from, to := time.Date(2027, 12, 15, 0, 0, 0, 0, time.UTC), time.Date(2028, 4, 30, 0, 0, 0, 0, time.UTC)
	for _, tc := range []struct {
		name  string
		terms StudioCostTerms
		want  []string
	}{
		{"the last day of a shorter month", StudioCostTerms{Day: 31, EveryMonths: 1, FromMonth: "2027-01"}, []string{"2027-12-31", "2028-01-31", "2028-02-29", "2028-03-31", "2028-04-30"}},
		{"before the period starts", StudioCostTerms{Day: 5, EveryMonths: 1, FromMonth: "2027-12"}, []string{"2028-01-05", "2028-02-05", "2028-03-05", "2028-04-05"}},
		{"every two months from its first", StudioCostTerms{Day: 20, EveryMonths: 2, FromMonth: "2027-10"}, []string{"2027-12-20", "2028-02-20", "2028-04-20"}},
		{"every three months until its last", StudioCostTerms{Day: 20, EveryMonths: 3, FromMonth: "2027-09", LastMonth: "2028-02"}, []string{"2027-12-20"}},
		{"once a year", StudioCostTerms{Day: 10, EveryMonths: 12, FromMonth: "2025-03"}, []string{"2028-03-10"}},
		{"only once", StudioCostTerms{Day: 30, EveryMonths: StudioCostOnce, FromMonth: "2028-02"}, []string{"2028-02-29"}},
	} {
		if got := dueDays(StudioCostPlan{Versions: []StudioCostTerms{tc.terms}}, from, to); !slices.Equal(got, tc.want) {
			t.Errorf("%s: %v, want %v", tc.name, got, tc.want)
		}
	}
}

func TestStudioCostKeepsEarlierVersions(t *testing.T) {
	t.Parallel()
	plan := StudioCostPlan{
		Versions: []StudioCostTerms{
			{Name: "房租", Amount: 30000, Day: 28, EveryMonths: 1, FromMonth: "2026-10"},
			{Name: "新房租", Amount: 36000, Day: 5, EveryMonths: 1, FromMonth: "2027-01"},
		},
		StoppedOn:  "2027-02-10",
		MonthsPaid: map[string]int64{"2026-11": 0, "2027-02": 20000},
	}
	got := plan.DueBetween(time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC), time.Date(2027, 6, 1, 0, 0, 0, 0, time.UTC))
	want := []StudioCostDue{
		{Month: "2026-10", On: "2026-10-28", Name: "房租", Amount: 30000, UsualAmount: 30000},
		{Month: "2026-11", On: "2026-11-28", Name: "房租", Amount: 0, UsualAmount: 30000},
		{Month: "2026-12", On: "2026-12-28", Name: "房租", Amount: 30000, UsualAmount: 30000},
		{Month: "2027-01", On: "2027-01-05", Name: "新房租", Amount: 36000, UsualAmount: 36000},
		{Month: "2027-02", On: "2027-02-05", Name: "新房租", Amount: 20000, UsualAmount: 36000},
	}
	if !slices.Equal(got, want) {
		t.Errorf("due = %+v", got)
	}
}
