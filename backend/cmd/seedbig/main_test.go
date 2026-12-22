package main

import (
	"slices"
	"testing"
	"time"
)

func TestSeedClockUsesGivenDateAtMidnightUTC(t *testing.T) {
	got, err := seedClock("2026-12-15")
	if err != nil {
		t.Fatal(err)
	}
	if want := time.Date(2026, 12, 15, 0, 0, 0, 0, time.UTC); !got.Equal(want) || got.Location() != time.UTC {
		t.Fatalf("got %v, want %v", got, want)
	}
	if _, err := seedClock("15/12/2026"); err == nil {
		t.Fatal("expected an error for a malformed date")
	}
	if now, err := seedClock(""); err != nil || time.Since(now) > time.Minute {
		t.Fatalf("empty date should mean now: %v %v", now, err)
	}
}

func TestHomePathsUseTaipeiTodayAndTomorrow(t *testing.T) {
	paths := homePaths(time.Date(2026, 12, 19, 17, 0, 0, 0, time.UTC))
	for _, want := range []string{"/api/cases", "/api/stop-notices", "/api/overpayments", "/api/task-snoozes", "/api/schedule?from=2026-12-20&to=2026-12-20", "/api/day-reminders?day=2026-12-21"} {
		if !slices.Contains(paths, want) {
			t.Errorf("home paths %v lack %s", paths, want)
		}
	}
}
