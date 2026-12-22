package domain

import "testing"

func TestTaxRoundsHalfUpToWholeDollars(t *testing.T) {
	cases := []struct {
		base    int64
		percent int
		want    int64
	}{
		{100000, 5, 5000},
		{10, 5, 1},
		{9, 5, 0},
		{-30, 5, -2},
		{123456, 0, 0},
	}
	for _, c := range cases {
		if got := Tax(c.base, c.percent); got != c.want {
			t.Errorf("Tax(%d, %d) = %d, want %d", c.base, c.percent, got, c.want)
		}
	}
}

func TestOnlyNoTaxOrBusinessTaxIsValid(t *testing.T) {
	for percent, want := range map[int]bool{0: true, 5: true, 10: false, -5: false} {
		if ValidTaxRate(percent) != want {
			t.Errorf("ValidTaxRate(%d) != %v", percent, want)
		}
	}
}

func TestQuoteAmountsTaxTheDiscountedSubtotal(t *testing.T) {
	items := []LineItem{{QuantityMilli: 1000, UnitPrice: 100000}, {QuantityMilli: 2500, UnitPrice: 4000}}
	got := QuoteAmountsOf(items, 10000, 0, BusinessTaxPercent)
	want := QuoteAmounts{Subtotal: 110000, Discount: 10000, Tax: 5000, Total: 105000}
	if got != want {
		t.Fatalf("QuoteAmountsOf = %+v, want %+v", got, want)
	}
	if untaxed := QuoteAmountsOf(items, 10000, 0, 0); untaxed.Total != 100000 || untaxed.Tax != 0 {
		t.Fatalf("untaxed amounts = %+v", untaxed)
	}
}

func TestSplitTaxIncludedRoundsNetAndKeepsTheSum(t *testing.T) {
	cases := []struct {
		amount, net, tax int64
	}{
		{105000, 100000, 5000},
		{100000, 95238, 4762},
		{7000, 6667, 333},
		{1000, 952, 48},
		{21, 20, 1},
		{10, 10, 0},
		{31, 30, 1},
		{0, 0, 0},
		{-105, -100, -5},
	}
	for _, c := range cases {
		net, tax := SplitTaxIncluded(c.amount)
		if net != c.net || tax != c.tax {
			t.Fatalf("SplitTaxIncluded(%d) = %d, %d; want %d, %d", c.amount, net, tax, c.net, c.tax)
		}
	}
}
