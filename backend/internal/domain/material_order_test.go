package domain

import (
	"fmt"
	"testing"
)

func TestMaterialOrderWarnings(t *testing.T) {
	cases := []struct {
		name                                     string
		expectedOn, arrivedOn, crewStartsOn, now string
		want                                     string
	}{
		{"no expected date", "", "", "2026-12-20", "2026-12-19", "[]"},
		{"arrives before crew", "2026-12-19", "", "2026-12-20", "2026-12-19", "[]"},
		{"arrives the day crew starts", "2026-12-20", "", "2026-12-20", "2026-12-19", "[]"},
		{"arrives after crew starts", "2026-12-21", "", "2026-12-20", "2026-12-19", "[late_for_crew]"},
		{"no crew for the trade", "2026-12-21", "", "", "2026-12-19", "[]"},
		{"expected today is not overdue", "2026-12-19", "", "", "2026-12-19", "[]"},
		{"expected yesterday", "2026-12-18", "", "", "2026-12-19", "[overdue]"},
		{"overdue and after crew start", "2026-12-18", "", "2026-12-10", "2026-12-19", "[late_for_crew overdue]"},
		{"arrived clears warnings", "2026-12-18", "2026-12-19", "2026-12-10", "2026-12-19", "[]"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := fmt.Sprint(MaterialOrderWarnings(tc.expectedOn, tc.arrivedOn, tc.crewStartsOn, tc.now)); got != tc.want {
				t.Fatalf("got %s, want %s", got, tc.want)
			}
		})
	}
}

func TestLatestOrderDayAndWhenItIsDue(t *testing.T) {
	cases := []struct {
		name         string
		crewStartsOn string
		leadDays     int
		orderBy      string
		due          bool
	}{
		{"no crew scheduled", "", 14, "", false},
		{"four days left", "2026-12-30", 7, "2026-12-23", false},
		{"three days left", "2026-12-29", 7, "2026-12-22", true},
		{"already late", "2026-12-20", 14, "2026-12-06", true},
		{"no lead time and the crew starts in a week", "2026-12-26", 0, "", true},
		{"no lead time and the crew starts later", "2026-12-27", 0, "", false},
	}
	for _, tc := range cases {
		orderBy := LatestOrderDay(tc.crewStartsOn, tc.leadDays)
		if due := OrderDue(tc.crewStartsOn, orderBy, "2026-12-19"); orderBy != tc.orderBy || due != tc.due {
			t.Errorf("%s: order by %q, due %v", tc.name, orderBy, due)
		}
	}
}
