package domain

import (
	"slices"
	"testing"
	"time"
)

func day(value string) time.Time {
	parsed, err := time.Parse(time.DateOnly, value)
	if err != nil {
		panic(err)
	}
	return parsed
}

func TestWeekStartIsMonday(t *testing.T) {
	cases := map[string]string{
		"2026-12-07": "2026-12-07",
		"2026-12-10": "2026-12-07",
		"2026-12-13": "2026-12-07",
		"2026-12-14": "2026-12-14",
		"2027-01-01": "2026-12-28",
	}
	for input, want := range cases {
		if got := WeekStart(day(input)).Format(time.DateOnly); got != want {
			t.Errorf("WeekStart(%s) = %s, want %s", input, got, want)
		}
	}
}

func TestSpreadDaysPlacesFirstAtStartAndLastAtFinish(t *testing.T) {
	got := SpreadDays(day("2026-12-01"), day("2026-12-31"), 4)
	want := []string{"2026-12-01", "2026-12-11", "2026-12-21", "2026-12-31"}
	for i := range want {
		if got[i].Format(time.DateOnly) != want[i] {
			t.Fatalf("SpreadDays = %v, want %v", got, want)
		}
	}
	if single := SpreadDays(day("2026-12-01"), day("2026-12-31"), 1); !single[0].Equal(day("2026-12-01")) {
		t.Errorf("single milestone = %v, want the start day", single)
	}
	if len(SpreadDays(day("2026-12-01"), day("2026-12-31"), 0)) != 0 {
		t.Error("no milestones should give no days")
	}
}

func TestSplitByWeightsKeepsTheTotal(t *testing.T) {
	cases := []struct {
		total   int64
		weights []int64
		want    []int64
	}{
		{100000, []int64{1, 1, 1}, []int64{33333, 33334, 33333}},
		{90000, []int64{2, 1}, []int64{60000, 30000}},
		{5000, []int64{0, 0}, []int64{0, 0}},
		{7, []int64{3}, []int64{7}},
	}
	for _, tc := range cases {
		if got := SplitByWeights(tc.total, tc.weights); !slices.Equal(got, tc.want) {
			t.Errorf("SplitByWeights(%d, %v) = %v, want %v", tc.total, tc.weights, got, tc.want)
		}
	}
}

func TestScheduleSpreadNeedsValidPlannedDates(t *testing.T) {
	if days, ok := ScheduleSpread("2026-12-01", "2026-12-31", 4); !ok || days[3].Format(time.DateOnly) != "2026-12-31" {
		t.Fatalf("ScheduleSpread = %v %t", days, ok)
	}
	for _, dates := range [][2]string{{"", "2026-12-31"}, {"2026-12-01", ""}, {"2026-12-31", "2026-12-01"}} {
		if _, ok := ScheduleSpread(dates[0], dates[1], 3); ok {
			t.Fatalf("ScheduleSpread(%q, %q) should not be scheduled", dates[0], dates[1])
		}
	}
	if _, ok := ScheduleSpread("2026-12-01", "2026-12-31", 0); ok {
		t.Fatal("ScheduleSpread with no milestones should not be scheduled")
	}
	if !RetentionLikeMilestone("保固金", 0) || !RetentionLikeMilestone("尾款", 12) || RetentionLikeMilestone("尾款", 0) {
		t.Fatal("RetentionLikeMilestone mismatch")
	}
}
