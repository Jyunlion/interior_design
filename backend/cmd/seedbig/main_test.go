package main

import (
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
