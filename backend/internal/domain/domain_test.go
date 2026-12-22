package domain

import (
	"slices"
	"testing"
	"time"
)

func TestLineItemAmountRoundsHalfUp(t *testing.T) {
	cases := []struct {
		name string
		item LineItem
		want int64
	}{
		{"whole quantity", LineItem{QuantityMilli: 3000, UnitPrice: 1200}, 3600},
		{"fractional ping", LineItem{QuantityMilli: 2500, UnitPrice: 3333}, 8333},
		{"rounds half up", LineItem{QuantityMilli: 1500, UnitPrice: 3}, 5},
		{"negative quantity for deduction", LineItem{QuantityMilli: -1500, UnitPrice: 3}, -5},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := tc.item.Amount(); got != tc.want {
				t.Fatalf("Amount() = %d, want %d", got, tc.want)
			}
		})
	}
}

func TestTotalSumsItems(t *testing.T) {
	items := []LineItem{
		{QuantityMilli: 1000, UnitPrice: 500},
		{QuantityMilli: 2000, UnitPrice: 250},
		{QuantityMilli: -1000, UnitPrice: 100},
	}
	if got := Total(items); got != 900 {
		t.Fatalf("Total() = %d, want 900", got)
	}
}

func TestExceedsChangeOrderWarning(t *testing.T) {
	cases := []struct {
		name      string
		changeNet int64
		base      int64
		want      bool
	}{
		{"at threshold", 200, 1000, false},
		{"above threshold", 201, 1000, true},
		{"large deduction", -300, 1000, true},
		{"no base with change", 100, 0, true},
		{"no base no change", 0, 0, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := ExceedsChangeOrderWarning(tc.changeNet, tc.base); got != tc.want {
				t.Fatalf("got %v, want %v", got, tc.want)
			}
		})
	}
}

func TestSplitByTemplateKeepsTotal(t *testing.T) {
	parts := SplitByTemplate(1000003, DefaultMilestones)
	var sum int64
	for _, part := range parts {
		sum += part.Amount
	}
	if sum != 1000003 {
		t.Fatalf("sum = %d, want 1000003", sum)
	}
	if parts[0].Amount != 200001 {
		t.Fatalf("first = %d, want 200001", parts[0].Amount)
	}
	if len(parts) != len(DefaultMilestones) {
		t.Fatalf("len = %d", len(parts))
	}
}

func TestSplitBySharesKeepsTotalWithoutNegativeAmounts(t *testing.T) {
	cases := []struct {
		total  int64
		shares []int64
		want   []int64
	}{
		{651000, []int64{30000, 40000, 30000}, []int64{195300, 260400, 195300}},
		{100000, []int64{33333, 33333, 33334}, []int64{33333, 33333, 33334}},
		{3, []int64{20000, 20000, 20000, 20000, 15000, 5000}, []int64{1, 1, 1, 0, 0, 0}},
		{0, []int64{50000, 50000}, []int64{0, 0}},
	}
	for _, tc := range cases {
		got := SplitByShares(tc.total, tc.shares)
		if !slices.Equal(got, tc.want) || !IsPercentSplit(got, tc.shares) {
			t.Fatalf("split of %d = %v, want %v", tc.total, got, tc.want)
		}
	}
	if IsPercentSplit([]int64{30, 40, 30}, []int64{0, 0, 0}) || IsPercentSplit([]int64{31, 40, 29}, []int64{30000, 40000, 30000}) || IsPercentSplit([]int64{50, 50}, []int64{50000, 40000}) {
		t.Fatal("typed amounts must not count as a percentage split")
	}
}

func TestStatusOfPayment(t *testing.T) {
	now := time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC)
	recent := now.Add(-48 * time.Hour)
	old := now.Add(-8 * 24 * time.Hour)
	paid := now.Add(-time.Hour)
	cases := []struct {
		name      string
		requested *time.Time
		paid      *time.Time
		want      PaymentStatus
	}{
		{"not requested", nil, nil, PaymentPending},
		{"requested recently", &recent, nil, PaymentRequested},
		{"requested over seven days", &old, nil, PaymentOverdue},
		{"paid", &old, &paid, PaymentPaid},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := StatusOfPayment(tc.requested, tc.paid, "", now); got != tc.want {
				t.Fatalf("got %s, want %s", got, tc.want)
			}
		})
	}
}

func TestPaymentDueOnIsSevenTaipeiDaysAfterRequest(t *testing.T) {
	lateEvening := time.Date(2026, 12, 10, 17, 30, 0, 0, time.UTC)
	if got := PaymentDueOn(lateEvening).Format(time.DateOnly); got != "2026-12-18" {
		t.Fatalf("due on %s, want 2026-12-18", got)
	}
}

func TestStatusOfMilestoneWithPartialPayment(t *testing.T) {
	now := time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC)
	recent := now.Add(-48 * time.Hour)
	old := now.Add(-8 * 24 * time.Hour)
	paid := now.Add(-time.Hour)
	cases := []struct {
		name       string
		requested  *time.Time
		paid       *time.Time
		paidAmount int64
		want       PaymentStatus
	}{
		{"requested nothing paid", &recent, nil, 0, PaymentRequested},
		{"requested part paid", &recent, nil, 30000, PaymentPartial},
		{"overdue part paid stays overdue", &old, nil, 30000, PaymentOverdue},
		{"closed", &old, &paid, 30000, PaymentPaid},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := StatusOfMilestone(tc.requested, tc.paid, tc.paidAmount, "", now); got != tc.want {
				t.Fatalf("got %s, want %s", got, tc.want)
			}
		})
	}
}

func TestPaymentDaysOverdueCountsTaipeiDaysPastDueDate(t *testing.T) {
	requested := time.Date(2026, 12, 10, 17, 30, 0, 0, time.UTC)
	cases := []struct {
		now  time.Time
		want int
	}{
		{time.Date(2026, 12, 18, 15, 59, 0, 0, time.UTC), 0},
		{time.Date(2026, 12, 18, 16, 0, 0, 0, time.UTC), 1},
		{time.Date(2026, 12, 25, 3, 0, 0, 0, time.UTC), 7},
		{time.Date(2026, 12, 11, 3, 0, 0, 0, time.UTC), 0},
	}
	for _, tc := range cases {
		if got := PaymentDaysOverdue(PaymentDueOn(requested), tc.now); got != tc.want {
			t.Fatalf("days overdue at %s = %d, want %d", tc.now, got, tc.want)
		}
	}
}

func TestPaymentOverdueStartsTheTaipeiDayAfterTheDueDate(t *testing.T) {
	requested := time.Date(2026, 12, 10, 17, 30, 0, 0, time.UTC)
	cases := []struct {
		name string
		now  time.Time
		want PaymentStatus
	}{
		{"after seven times 24 hours but still the due day", time.Date(2026, 12, 18, 15, 59, 0, 0, time.UTC), PaymentRequested},
		{"first minute of the next Taipei day", time.Date(2026, 12, 18, 16, 0, 0, 0, time.UTC), PaymentOverdue},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := StatusOfPayment(&requested, nil, "", tc.now); got != tc.want {
				t.Fatalf("got %s, want %s", got, tc.want)
			}
			if got := PaymentIsOverdue(PaymentDueOn(requested), tc.now); got != (tc.want == PaymentOverdue) {
				t.Fatalf("PaymentIsOverdue = %v", got)
			}
		})
	}
}

func TestPaymentOverdueRequestedBeforeMatchesPaymentIsOverdue(t *testing.T) {
	now := time.Date(2026, 12, 18, 16, 0, 0, 0, time.UTC)
	cutoff := PaymentOverdueRequestedBefore(now)
	if got := cutoff.UTC().Format(time.RFC3339); got != "2026-12-11T16:00:00Z" {
		t.Fatalf("cutoff %s", got)
	}
	for _, requested := range []time.Time{cutoff.Add(-time.Second), cutoff, cutoff.Add(time.Second)} {
		if PaymentIsOverdue(PaymentDueOn(requested), now) != requested.Before(cutoff) {
			t.Fatalf("requested %s: overdue %v, before cutoff %v", requested, PaymentIsOverdue(PaymentDueOn(requested), now), requested.Before(cutoff))
		}
	}
}
