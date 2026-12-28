package domain

import (
	"math"
	"testing"
)

func TestPriceAdjustmentApply(t *testing.T) {
	cases := []struct {
		name        string
		adjustment  PriceAdjustment
		price       int64
		want        int64
		wantClamped bool
	}{
		{"percent under 1000 rounds to dollar", PriceAdjustment{PriceAdjustPercent, 5}, 333, 350, false},
		{"percent under 1000 rounds half up", PriceAdjustment{PriceAdjustPercent, 10}, 255, 281, false},
		{"percent at or over 1000 rounds to ten", PriceAdjustment{PriceAdjustPercent, 5}, 3800, 3990, false},
		{"percent rounds half up to ten", PriceAdjustment{PriceAdjustPercent, 3}, 1250, 1290, false},
		{"percent crossing 1000 uses ten", PriceAdjustment{PriceAdjustPercent, 10}, 950, 1050, false},
		{"percent result 999 stays dollar", PriceAdjustment{PriceAdjustPercent, 11}, 900, 999, false},
		{"percent down rounds half up", PriceAdjustment{PriceAdjustPercent, -50}, 1201, 601, false},
		{"amount adds exact", PriceAdjustment{PriceAdjustAmount, 123}, 1000, 1123, false},
		{"amount clamps at zero", PriceAdjustment{PriceAdjustAmount, -500}, 300, 0, true},
		{"amount to exactly zero is not clamped", PriceAdjustment{PriceAdjustAmount, -300}, 300, 0, false},
		{"unpriced stays zero", PriceAdjustment{PriceAdjustAmount, 500}, 0, 0, false},
		{"zero value keeps price", PriceAdjustment{PriceAdjustPercent, 0}, 1234, 1234, false},
	}
	for _, c := range cases {
		got, clamped := c.adjustment.Apply(c.price)
		if got != c.want || clamped != c.wantClamped {
			t.Errorf("%s: Apply(%d) = %d, %v; want %d, %v", c.name, c.price, got, clamped, c.want, c.wantClamped)
		}
	}
}

func TestPriceAdjustmentValidate(t *testing.T) {
	valid := []PriceAdjustment{{PriceAdjustPercent, -50}, {PriceAdjustPercent, 100}, {PriceAdjustAmount, -1_000_000}, {PriceAdjustAmount, 0}}
	for _, a := range valid {
		if err := a.Validate(); err != nil {
			t.Errorf("%+v: unexpected %v", a, err)
		}
	}
	invalid := []PriceAdjustment{{PriceAdjustPercent, -51}, {PriceAdjustPercent, 101}, {PriceAdjustAmount, 1_000_001}, {"double", 1}}
	for _, a := range invalid {
		if err := a.Validate(); err == nil {
			t.Errorf("%+v: want error", a)
		}
	}
}

func TestPriceKeepingMarginNeverLowersTheMargin(t *testing.T) {
	t.Parallel()
	for _, c := range []struct{ price, cost, newCost, want int64 }{
		{3800, 2500, 2700, 4110},
		{333, 200, 210, 350},
		{950, 500, 550, 1050},
		{3800, 2500, 2300, 3500},
		{3805, 2500, 2500, 3805},
		{0, 2500, 2700, 0},
		{3800, 0, 0, 3800},
		{3800, 2500, 0, 3800},
		{math.MaxInt64, 2, 4, math.MaxInt64},
	} {
		got := PriceKeepingMargin(c.price, c.cost, c.newCost)
		if got != c.want {
			t.Errorf("PriceKeepingMargin(%d, %d, %d) = %d, want %d", c.price, c.cost, c.newCost, got, c.want)
		}
	}
	for cost := int64(1); cost < 4000; cost += 37 {
		for _, newCost := range []int64{cost + 1, cost * 108 / 100, cost * 2} {
			price := cost*4/3 + 1
			if kept := PriceKeepingMargin(price, cost, newCost); (kept-newCost)*price < (price-cost)*kept {
				t.Errorf("cost %d to %d: price %d to %d lowers the margin", cost, newCost, price, kept)
			}
		}
	}
}
