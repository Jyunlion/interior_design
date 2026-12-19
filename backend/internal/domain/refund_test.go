package domain

import "testing"

func TestRefundableAmount(t *testing.T) {
	t.Parallel()
	cases := []struct {
		balance, refunded, want int64
	}{
		{balance: 5000, refunded: 0, want: 0},
		{balance: -5000, refunded: 0, want: 5000},
		{balance: -5000, refunded: 2000, want: 3000},
		{balance: -5000, refunded: 5000, want: 0},
		{balance: -1000, refunded: 3000, want: 0},
	}
	for _, c := range cases {
		if got := RefundableAmount(c.balance, c.refunded); got != c.want {
			t.Errorf("RefundableAmount(%d, %d) = %d, want %d", c.balance, c.refunded, got, c.want)
		}
	}
}

func TestDueAfterRefunds(t *testing.T) {
	t.Parallel()
	if got := DueAfterRefunds(-5000, 2000); got != -3000 {
		t.Fatalf("partly refunded = %d", got)
	}
	if got := DueAfterRefunds(-5000, 5000); got != 0 {
		t.Fatalf("fully refunded = %d", got)
	}
}
