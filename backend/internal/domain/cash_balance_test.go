package domain

import (
	"testing"
	"time"
)

func TestCashBalanceAsksForACheckAfterTwoWeeksOrManyMoves(t *testing.T) {
	t.Parallel()
	entered := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	for _, tt := range []struct {
		days, moves int
		fromPhone   bool
		want        CashBalanceCheck
	}{
		{days: 0, moves: 0, want: ""},
		{days: 14, moves: 19, want: ""},
		{days: 15, moves: 0, want: CashBalanceOld},
		{days: 2, moves: 20, want: CashBalanceManyMoves},
		{days: 0, moves: 0, fromPhone: true, want: CashBalanceFromPhone},
	} {
		if got := CashBalanceCheckNeeded(entered, entered.AddDate(0, 0, tt.days), tt.moves, tt.fromPhone); got != tt.want {
			t.Errorf("%d days, %d moves, from phone %v: check = %q, want %q", tt.days, tt.moves, tt.fromPhone, got, tt.want)
		}
	}
}

func TestLongOverdueStartsAfterThirtyDays(t *testing.T) {
	t.Parallel()
	due := time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC)
	for days, want := range map[int]int{-3: 0, 0: 0, 30: 0, 31: 31, 90: 90} {
		if got := LongOverdueDays(due, due.AddDate(0, 0, days)); got != want {
			t.Errorf("%d days late = %d, want %d", days, got, want)
		}
	}
}
