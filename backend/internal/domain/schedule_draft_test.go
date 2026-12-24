package domain

import (
	"slices"
	"testing"
)

func TestTradesFollowTheUsualOrderOnSite(t *testing.T) {
	t.Parallel()
	trades := []string{"清潔工程", "系統櫃", "鐘點搬運", "油漆", "木地板", "泥作", "冷氣", "水電工程", "鋁門窗", "拆除", "木作", "防水", "保護"}
	slices.SortStableFunc(trades, InSiteOrder)
	want := []string{"保護", "拆除", "鋁門窗", "水電工程", "冷氣", "泥作", "防水", "木作", "油漆", "系統櫃", "木地板", "鐘點搬運", "清潔工程"}
	if !slices.Equal(trades, want) {
		t.Fatalf("order = %v, want %v", trades, want)
	}
}

func TestUsualTradeDaysGrowWithTheAmountWithinBounds(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		trade  string
		amount int64
		want   int
	}{
		{"水電工程", 0, 3}, {"水電", 181_100, 8}, {"水電", 9_000_000, 15}, {"泥作", 30_000, 4}, {"保護", 24_600, 1}, {"鐘點搬運", 90_000, 3}, {"木作", -5000, 4},
	} {
		if got := UsualTradeDays(tc.trade, tc.amount); got != tc.want {
			t.Errorf("%s %d: got %d days, want %d", tc.trade, tc.amount, got, tc.want)
		}
	}
}

func TestLearntTradeDaysComeFromFinishedWorkOfASimilarSize(t *testing.T) {
	t.Parallel()
	past := []PastTradeWork{
		{Days: 6, Amount: 100_000}, {Days: 9, Amount: 150_000}, {Days: 7, Amount: 120_000}, {Days: 30, Amount: 900_000}, {Days: 0, Amount: 110_000},
	}
	for name, tc := range map[string]struct {
		past        []PastTradeWork
		amount      int64
		days, works int
	}{
		"the middle one of the similar works": {past, 110_000, 7, 3},
		"too few of that size":                {past, 1_000_000, 0, 0},
		"one is not enough":                   {past[:1], 100_000, 0, 0},
		"works without an amount still count": {[]PastTradeWork{{Days: 4}, {Days: 5}}, 100_000, 5, 2},
	} {
		if days, works := LearntTradeDays(tc.past, tc.amount); days != tc.days || works != tc.works {
			t.Errorf("%s: got %d days of %d works, want %d of %d", name, days, works, tc.days, tc.works)
		}
	}
}
