package domain

import (
	"slices"
	"testing"
)

func TestTrimBilledFeesStopsAtMoneyAlreadyCommitted(t *testing.T) {
	fees := []BilledFee{{Amount: 30000, Committed: 12000}, {Amount: 40000}, {Amount: 30000, Committed: 5000}}
	for _, tc := range []struct {
		total int64
		want  []int64
	}{
		{100000, []int64{30000, 40000, 30000}},
		{120000, []int64{30000, 40000, 30000}},
		{90000, []int64{30000, 40000, 20000}},
		{50000, []int64{30000, 15000, 5000}},
		{20000, []int64{15000, 0, 5000}},
		{10000, []int64{12000, 0, 5000}},
	} {
		if got := TrimBilledFees(fees, tc.total); !slices.Equal(got, tc.want) {
			t.Errorf("total %d: got %v, want %v", tc.total, got, tc.want)
		}
	}
}
