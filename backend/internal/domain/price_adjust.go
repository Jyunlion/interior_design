package domain

import (
	"errors"
	"math"
)

type PriceAdjustMode string

const (
	PriceAdjustPercent PriceAdjustMode = "percent"
	PriceAdjustAmount  PriceAdjustMode = "amount"
)

const (
	MinPriceAdjustPercent = -50
	MaxPriceAdjustPercent = 100
	MaxPriceAdjustAmount  = 1_000_000
	tenDollarRoundingFrom = 1000
)

var ErrPriceAdjustOutOfRange = errors.New("price adjustment is out of range")

type PriceAdjustment struct {
	Mode  PriceAdjustMode
	Value int64
}

func (a PriceAdjustment) Validate() error {
	switch a.Mode {
	case PriceAdjustPercent:
		if a.Value < MinPriceAdjustPercent || a.Value > MaxPriceAdjustPercent {
			return ErrPriceAdjustOutOfRange
		}
	case PriceAdjustAmount:
		if a.Value < -MaxPriceAdjustAmount || a.Value > MaxPriceAdjustAmount {
			return ErrPriceAdjustOutOfRange
		}
	default:
		return ErrPriceAdjustOutOfRange
	}
	return nil
}

func (a PriceAdjustment) Apply(price int64) (adjusted int64, clamped bool) {
	if price <= 0 || a.Value == 0 {
		return price, false
	}
	if a.Mode == PriceAdjustAmount {
		adjusted = price + a.Value
		if adjusted < 0 {
			return 0, true
		}
		return adjusted, false
	}
	scaled := price * (100 + a.Value)
	if scaled >= tenDollarRoundingFrom*100 {
		return roundDiv(scaled, 1000) * 10, false
	}
	return roundDiv(scaled, 100), false
}

func PriceKeepingMargin(price, cost, newCost int64) int64 {
	if price <= 0 || cost <= 0 || newCost <= 0 || newCost == cost || price > (math.MaxInt64-cost)/newCost {
		return price
	}
	kept := ceilDiv(price*newCost, cost)
	if kept >= tenDollarRoundingFrom {
		return ceilDiv(kept, 10) * 10
	}
	return kept
}

func ceilDiv(numerator, denominator int64) int64 {
	return (numerator + denominator - 1) / denominator
}
