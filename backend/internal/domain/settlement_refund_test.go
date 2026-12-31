package domain

import "testing"

func refundedSettlement(paid ...SettlementPayment) Settlement {
	payments := append([]SettlementPayment{{Name: "工程款", Amount: 100000, PaidAmount: 100000, PaidOn: "2026-12-01"}}, paid...)
	return NewSettlement(SettlementQuote{Version: 1, Subtotal: 100000, Total: 100000}, nil, payments, nil)
}

func TestPaymentsOfWhatARefundReopenedKeepTheSignedSettlement(t *testing.T) {
	signed := refundedSettlement()
	for _, tc := range []struct {
		name          string
		paid, due     int64
		refunded      int64
		want          bool
		wantUncovered int64
	}{
		{"part of it", 4000, 6000, 10000, true, 6000},
		{"all of it", 10000, 0, 10000, true, 0},
		{"more than it", 10001, 0, 10000, false, 0},
		{"with no refund", 4000, 0, 0, false, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			payment := SettlementPayment{Name: "尾款", Amount: tc.paid, PaidAmount: tc.paid, PaidOn: "2026-12-05"}
			now := refundedSettlement(payment)
			if got := signed.StillHolds(now, tc.refunded); got != tc.want {
				t.Fatalf("still holds = %v", got)
			}
			if since := signed.PaidSince(now, tc.refunded); since.Due != tc.due || since.Total != tc.paid {
				t.Fatalf("paid since = %+v", since)
			}
			if got := now.Uncovered([]SettlementPayment{payment}, tc.refunded); got != tc.wantUncovered {
				t.Fatalf("uncovered = %d", got)
			}
		})
	}
}

func TestRetentionIsHeldFromWhatARefundReopened(t *testing.T) {
	retention := SettlementPayment{Name: "保固金", Amount: 25000, RetentionMonths: 12}
	s := NewSettlement(SettlementQuote{Total: 75000}, nil, []SettlementPayment{{Name: "工程款", Amount: 75000, PaidAmount: 75000, PaidOn: "2026-12-01"}, retention}, nil)
	if after := s.AfterRefunds(10000); after.Balance != 10000 || after.RetentionHeld != 10000 || after.DueNow != 0 {
		t.Fatalf("after refunds = %+v", after)
	}
	if s.AfterRefunds(0).DueNow != s.DueNow || s.RetentionHeld != 0 {
		t.Fatal("no refund changes nothing")
	}
}
