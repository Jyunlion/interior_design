package domain

import (
	"testing"
	"time"
)

func TestNightWorkBelongsToTheDayItStarted(t *testing.T) {
	t.Parallel()
	for at, want := range map[string]string{
		"2026-12-01T17:30:00+08:00": "2026-12-01",
		"2026-12-01T23:59:00+08:00": "2026-12-01",
		"2026-12-02T00:30:00+08:00": "2026-12-01",
		"2026-12-02T04:59:00+08:00": "2026-12-01",
		"2026-12-02T05:00:00+08:00": "2026-12-02",
		"2026-12-01T22:00:00Z":      "2026-12-02",
	} {
		moment, err := time.Parse(time.RFC3339, at)
		if err != nil {
			t.Fatal(err)
		}
		if got := ShiftDay(moment); got != want {
			t.Errorf("ShiftDay(%s) = %s, want %s", at, got, want)
		}
	}
}
