package store

import (
	"slices"
	"testing"
)

func TestNormalizedTradesDropsTradeWrittenDifferently(t *testing.T) {
	t.Parallel()
	got := normalizedTrades([]string{" 水電 ", "水電工程", "木作", "", "木工", "電工"})
	if want := []string{"水電", "木作", "電工"}; !slices.Equal(got, want) {
		t.Fatalf("normalizedTrades = %v, want %v", got, want)
	}
}
