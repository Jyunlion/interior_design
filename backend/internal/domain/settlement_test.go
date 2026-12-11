package domain

import "testing"

func TestSettlementAddsChangesToDiscountedQuote(t *testing.T) {
	quote := SettlementQuote{Version: 2, Subtotal: 520000, Discount: 20000, Total: 500000}
	changes := []SettlementChange{
		{Number: 1, Title: "追加層板", Total: 30000},
		{Number: 2, Title: "取消壁紙", Total: -12000},
		{Number: 3, Title: "追加插座", Total: 4500},
	}
	milestones := []SettlementPayment{
		{Name: "開工", Amount: 200000, PaidAmount: 200000, PaidOn: "2026-10-01", ReceiptNo: "AB-1"},
		{Name: "完工", Amount: 297500, PaidAmount: 290000, PaidOn: "2026-11-30"},
		{Name: "尾款", Amount: 0},
		{Name: "保固金", Amount: 25000, RetentionMonths: 12},
	}
	fees := []SettlementPayment{
		{Name: "丈量費", Amount: 3000, PaidAmount: 3000, PaidOn: "2026-09-01"},
		{Name: "設計費", Amount: 60000},
	}
	s := NewSettlement(quote, changes, milestones, fees)
	if s.AddedTotal != 34500 || s.DeductedTotal != -12000 || s.ContractTotal != 522500 {
		t.Fatalf("added/deducted/contract = %d/%d/%d", s.AddedTotal, s.DeductedTotal, s.ContractTotal)
	}
	if s.PaidTotal != 490000 || len(s.Payments) != 2 || s.Balance != 32500 {
		t.Fatalf("paid/payments/balance = %d/%d/%d", s.PaidTotal, len(s.Payments), s.Balance)
	}
	if s.RetentionHeld != 25000 || s.DueNow != 7500 || len(s.Retention) != 1 {
		t.Fatalf("retention/dueNow = %d/%d (%d)", s.RetentionHeld, s.DueNow, len(s.Retention))
	}
	if s.DesignFeeTotal != 63000 || s.DesignPaidTotal != 3000 || s.DesignBalance != 60000 {
		t.Fatalf("design fees = %d/%d/%d", s.DesignFeeTotal, s.DesignPaidTotal, s.DesignBalance)
	}
}

func TestSettlementRetentionNeverExceedsBalance(t *testing.T) {
	s := NewSettlement(SettlementQuote{Total: 100000}, nil, []SettlementPayment{
		{Name: "全款", Amount: 95000, PaidAmount: 98000, PaidOn: "2026-11-01"},
		{Name: "保固金", Amount: 5000, RetentionMonths: 6},
	}, nil)
	if s.Balance != 2000 || s.RetentionHeld != 2000 || s.DueNow != 0 {
		t.Fatalf("balance/retention/dueNow = %d/%d/%d", s.Balance, s.RetentionHeld, s.DueNow)
	}
	over := NewSettlement(SettlementQuote{Total: 100000}, nil, []SettlementPayment{
		{Name: "全款", Amount: 100000, PaidAmount: 101000, PaidOn: "2026-11-01"},
		{Name: "保固金", Amount: 5000, RetentionMonths: 6},
	}, nil)
	if over.Balance != -1000 || over.RetentionHeld != 0 || over.DueNow != -1000 {
		t.Fatalf("overpaid balance/retention/dueNow = %d/%d/%d", over.Balance, over.RetentionHeld, over.DueNow)
	}
	if over.Changes == nil || over.DesignFees == nil {
		t.Fatal("lists must not be nil")
	}
}

func TestSettlementAdvancesStaySeparateFromConstruction(t *testing.T) {
	base := NewSettlement(SettlementQuote{Total: 100000}, nil, []SettlementPayment{
		{Name: "全款", Amount: 100000, PaidAmount: 60000, PaidOn: "2026-11-01"},
	}, nil)
	s := base.WithAdvances([]SettlementAdvance{
		{SpentOn: "2026-10-03", Payee: "全國電子", Note: "冰箱", Amount: 32000},
		{SpentOn: "2026-10-09", Payee: "冠軍建材", Note: "業主自選磁磚", Amount: 18000},
	}, []SettlementPayment{
		{Name: "代墊款", Amount: 32000, PaidAmount: 32000, PaidOn: "2026-10-20"},
		{Name: "代墊款（二）", Amount: 18000},
	})
	if s.AdvanceTotal != 50000 || s.AdvancePaidTotal != 32000 || s.AdvanceBalance != 18000 || len(s.AdvancePayments) != 1 {
		t.Fatalf("advances = %d/%d/%d (%d)", s.AdvanceTotal, s.AdvancePaidTotal, s.AdvanceBalance, len(s.AdvancePayments))
	}
	if s.ContractTotal != base.ContractTotal || s.PaidTotal != base.PaidTotal || s.DueNow != base.DueNow {
		t.Fatalf("advances changed construction totals: %+v", s)
	}
}

func TestSettlementWithoutAdvancesHasEmptySection(t *testing.T) {
	s := NewSettlement(SettlementQuote{Total: 1000}, nil, nil, nil)
	if s.Advances == nil || s.AdvancePayments == nil || s.AdvanceTotal != 0 {
		t.Fatalf("empty advances = %+v", s)
	}
	old := Settlement{}.Normalized()
	if old.Advances == nil || old.AdvancePayments == nil || old.Changes == nil {
		t.Fatalf("normalized = %+v", old)
	}
}

func TestSettlementCountsPartialPaymentsAndWaivedShortfalls(t *testing.T) {
	s := NewSettlement(SettlementQuote{Total: 100000}, nil, []SettlementPayment{
		{Name: "第 1 期", Amount: 34920, PaidAmount: 30000, PaidOn: "2026-11-01", WaivedAmount: 4920},
		{Name: "第 2 期", Amount: 65080, PaidAmount: 60000, PaidOn: "2026-11-20"},
	}, []SettlementPayment{
		{Name: "設計費", Amount: 50000, PaidAmount: 48000, PaidOn: "2026-10-01", WaivedAmount: 2000},
	})
	if s.PaidTotal != 90000 || s.WaivedTotal != 4920 || s.Balance != 5080 || s.DueNow != 5080 {
		t.Fatalf("paid/waived/balance/dueNow = %d/%d/%d/%d", s.PaidTotal, s.WaivedTotal, s.Balance, s.DueNow)
	}
	if s.DesignBalance != 0 {
		t.Fatalf("design balance = %d, want 0 after the waiver", s.DesignBalance)
	}
	advances := s.WithAdvances([]SettlementAdvance{{Amount: 10000}}, []SettlementPayment{{Name: "代墊款", Amount: 10000, PaidAmount: 9500, PaidOn: "2026-11-02", WaivedAmount: 500}})
	if advances.AdvanceBalance != 0 {
		t.Fatalf("advance balance = %d, want 0", advances.AdvanceBalance)
	}
}
