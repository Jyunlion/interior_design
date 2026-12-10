package domain

import (
	"testing"
	"time"
)

func TestWarrantyFrom(t *testing.T) {
	start := time.Date(2025, 12, 20, 0, 0, 0, 0, time.UTC)
	cases := []struct {
		name     string
		now      time.Time
		daysLeft int
		status   WarrantyStatus
	}{
		{"active", time.Date(2026, 6, 1, 4, 0, 0, 0, time.UTC), 202, WarrantyActive},
		{"expiring uses Taipei date", time.Date(2026, 11, 19, 17, 0, 0, 0, time.UTC), 30, WarrantyExpiring},
		{"last day", time.Date(2026, 12, 20, 1, 0, 0, 0, time.UTC), 0, WarrantyExpiring},
		{"expired", time.Date(2026, 12, 21, 1, 0, 0, 0, time.UTC), -1, WarrantyExpired},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := WarrantyFrom(start, 12, tc.now)
			if got.EndsOn != "2026-12-20" || got.StartsOn != "2025-12-20" || got.DaysLeft != tc.daysLeft || got.Status != tc.status {
				t.Fatalf("got %+v", got)
			}
		})
	}
}
