package domain

import "testing"

func signedForPayment() (SettlementQuote, []SettlementPayment, []SettlementPayment) {
	quote := SettlementQuote{Version: 1, Subtotal: 500000, Total: 500000}
	milestones := []SettlementPayment{
		{Name: "開工", Amount: 200000, PaidAmount: 200000, PaidOn: "2026-10-01"},
		{Name: "完工", Amount: 275000, PaidAmount: 75000, PaidOn: "2026-11-01"},
		{Name: "保固金", Amount: 25000, RetentionMonths: 12},
	}
	fees := []SettlementPayment{{Name: "設計費", Amount: 60000}}
	return quote, milestones, fees
}

func TestSignedSettlementHoldsWhileOnlyPaymentsComeIn(t *testing.T) {
	quote, milestones, fees := signedForPayment()
	advances := []SettlementAdvance{{Payee: "燈飾店", Amount: 6000}}
	signed := NewSettlement(quote, nil, milestones, fees).WithAdvances(advances, []SettlementPayment{{Name: "代墊款", Amount: 6000}})
	if !signed.StillHolds(signed, 0) || signed.PaidSince(signed, 0) != nil {
		t.Fatal("nothing happened yet")
	}
	_, milestones, fees = signedForPayment()
	milestones[1].PaidAmount, milestones[1].PaidOn = 275000, "2026-12-09"
	fees[0].PaidAmount, fees[0].PaidOn = 60000, "2026-12-09"
	paid := NewSettlement(quote, nil, milestones, fees).WithAdvances(advances, []SettlementPayment{{Name: "代墊款", Amount: 6000, PaidAmount: 6000, PaidOn: "2026-12-09"}})
	if !signed.StillHolds(paid, 0) {
		t.Fatal("payments the settlement asked for must not change it")
	}
	since := signed.PaidSince(paid, 0)
	if since.Total != 266000 || since.Due != 0 || since.DesignDue != 0 || since.AdvanceDue != 0 || since.RetentionHeld != 25000 || len(since.Payments) != 3 || since.Payments[0].Amount != 200000 {
		t.Fatalf("paid since = %+v", since)
	}
	milestones[2].PaidAmount, milestones[2].PaidOn = 10000, "2027-12-10"
	half := NewSettlement(quote, nil, milestones, fees).WithAdvances(advances, []SettlementPayment{{Name: "代墊款", Amount: 6000, PaidAmount: 6000, PaidOn: "2026-12-09"}})
	if since := signed.PaidSince(half, 0); !signed.StillHolds(half, 0) || since.Due != 15000 || since.RetentionHeld != 0 {
		t.Fatalf("half of the retention = %+v", since)
	}
}

func TestSignedSettlementNoLongerHoldsOnceItsContentChanges(t *testing.T) {
	quote, milestones, fees := signedForPayment()
	signed := NewSettlement(quote, nil, milestones, fees)
	for name, change := range map[string]func(quote *SettlementQuote, milestones, fees []SettlementPayment) Settlement{
		"earlier payment reduced": func(q *SettlementQuote, m, f []SettlementPayment) Settlement {
			m[0].PaidAmount = 190000
			return NewSettlement(*q, nil, m, f)
		},
		"earlier payment gone": func(q *SettlementQuote, m, f []SettlementPayment) Settlement {
			return NewSettlement(*q, nil, m[1:], f)
		},
		"earlier receipt number corrected": func(q *SettlementQuote, m, f []SettlementPayment) Settlement {
			m[0].ReceiptNo = "AB-1"
			return NewSettlement(*q, nil, m, f)
		},
		"change order": func(q *SettlementQuote, m, f []SettlementPayment) Settlement {
			return NewSettlement(*q, []SettlementChange{{Number: 1, Total: 1}}, m, f)
		},
		"discount": func(q *SettlementQuote, m, f []SettlementPayment) Settlement {
			m[1].PaidAmount, m[1].WaivedAmount = 274000, 1000
			return NewSettlement(*q, nil, m, f)
		},
		"paid too much": func(q *SettlementQuote, m, f []SettlementPayment) Settlement {
			m[1].PaidAmount = 301000
			return NewSettlement(*q, nil, m, f)
		},
		"another design fee": func(q *SettlementQuote, m, f []SettlementPayment) Settlement {
			return NewSettlement(*q, nil, m, append(f, SettlementPayment{Name: "加購", Amount: 1000}))
		},
		"design fee paid too much": func(q *SettlementQuote, m, f []SettlementPayment) Settlement {
			f[0].PaidAmount, f[0].PaidOn = 61000, "2026-12-09"
			return NewSettlement(*q, nil, m, f)
		},
		"retention dropped": func(q *SettlementQuote, m, f []SettlementPayment) Settlement {
			return NewSettlement(*q, nil, m[:2], f)
		},
	} {
		q, m, f := signedForPayment()
		if signed.StillHolds(change(&q, m, f), 0) {
			t.Errorf("%s: still counts as signed", name)
		}
	}
}

func TestPaidListIsLeftOutWhenItDoesNotAddUp(t *testing.T) {
	quote, milestones, fees := signedForPayment()
	signed := NewSettlement(quote, nil, milestones, fees)
	milestones[0].Name = "開工款"
	milestones[1].PaidAmount = 100000
	since := signed.PaidSince(NewSettlement(quote, nil, milestones, fees), 0)
	if since.Total != 25000 || since.Due != 175000 || len(since.Payments) != 0 {
		t.Fatalf("renamed instalment = %+v", since)
	}
}
