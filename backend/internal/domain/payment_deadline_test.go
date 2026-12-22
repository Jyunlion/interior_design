package domain

import (
	"testing"
	"time"
)

func TestPaymentDeadlineFollowsTheAgreedDate(t *testing.T) {
	requested := time.Date(2026, 12, 10, 17, 30, 0, 0, time.UTC)
	cases := []struct {
		name       string
		agreed     string
		now        time.Time
		wantDue    string
		wantStatus PaymentStatus
		wantLate   int
	}{
		{"no agreed date keeps seven days", "", time.Date(2026, 12, 18, 16, 0, 0, 0, time.UTC), "2026-12-18", PaymentOverdue, 1},
		{"a later agreed date is not overdue yet", "2026-12-31", time.Date(2026, 12, 31, 15, 59, 0, 0, time.UTC), "2026-12-31", PaymentRequested, 0},
		{"overdue the Taipei day after the agreed date", "2026-12-31", time.Date(2026, 12, 31, 16, 0, 0, 0, time.UTC), "2026-12-31", PaymentOverdue, 1},
		{"an earlier agreed date is overdue sooner", "2026-12-12", time.Date(2026, 12, 14, 3, 0, 0, 0, time.UTC), "2026-12-12", PaymentOverdue, 2},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			due := PaymentDeadline(requested, tc.agreed)
			if got := due.Format(time.DateOnly); got != tc.wantDue {
				t.Fatalf("due on %s, want %s", got, tc.wantDue)
			}
			if got := StatusOfPayment(&requested, nil, tc.agreed, tc.now); got != tc.wantStatus {
				t.Fatalf("status %s, want %s", got, tc.wantStatus)
			}
			if got := PaymentDaysOverdue(due, tc.now); got != tc.wantLate {
				t.Fatalf("days overdue %d, want %d", got, tc.wantLate)
			}
		})
	}
}
