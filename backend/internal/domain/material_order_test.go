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
