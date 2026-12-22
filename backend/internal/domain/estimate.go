package domain

import (
	"math/big"
	"slices"
	"strings"
)

type EstimateLevel string

const (
	EstimateBasic    EstimateLevel = "basic"
	EstimateStandard EstimateLevel = "standard"
	EstimatePremium  EstimateLevel = "premium"
)

const (
	EstimateMinCases     = 3
	EstimateOtherTrade   = "其他"
	MaxEstimateAmount    = 1_000_000_000
	minEstimateAreaMilli = quantityScale
)

var estimateQuartiles = map[EstimateLevel][2]int{
	EstimateBasic:    {0, 2},
	EstimateStandard: {1, 3},
	EstimatePremium:  {2, 4},
}

func (level EstimateLevel) Valid() bool {
	_, ok := estimateQuartiles[level]
	return ok
}

type PastQuote struct {
	AreaMilli int64
	HouseType string
	Discount  int64
	Items     []LineItem
}

type EstimateBasis struct {
	AreaMilli int64
	HouseType string
	Level     EstimateLevel
}

type EstimateSuggestion struct {
	Trade  string
	Cases  int
	Common bool
	Low    int64
	High   int64
}

type EstimatePool struct {
	Quotes        []PastQuote
	SameHouseType bool
}

func EstimatePoolOf(quotes []PastQuote, houseType string) EstimatePool {
	usable, same := []PastQuote{}, []PastQuote{}
	for _, quote := range quotes {
		if !quote.Usable() {
			continue
		}
		usable = append(usable, quote)
		if houseType != "" && quote.HouseType == houseType {
			same = append(same, quote)
		}
	}
	if len(same) >= EstimateMinCases {
		return EstimatePool{Quotes: same, SameHouseType: true}
	}
	return EstimatePool{Quotes: usable}
}

type tradeRates struct {
	name  string
	rates []int64
}

func (pool EstimatePool) Suggest(basis EstimateBasis) []EstimateSuggestion {
	order := []string{}
	byTrade := map[string]*tradeRates{}
	for _, quote := range pool.Quotes {
		for _, trade := range quote.netByTrade() {
			key := TradeKey(trade.name)
			if byTrade[key] == nil {
				byTrade[key] = &tradeRates{name: trade.name}
				order = append(order, key)
			}
			byTrade[key].rates = append(byTrade[key].rates, roundDiv(trade.net*quantityScale, quote.AreaMilli))
		}
	}
	suggestions := make([]EstimateSuggestion, 0, len(order))
	for _, key := range order {
		trade := byTrade[key]
		suggestion := EstimateSuggestion{Trade: trade.name, Cases: len(trade.rates), Common: len(trade.rates)*2 >= len(pool.Quotes)}
		if len(trade.rates) >= EstimateMinCases {
			suggestion.Low, suggestion.High = estimateRange(trade.rates, basis)
		}
		suggestions = append(suggestions, suggestion)
	}
	return suggestions
}

func (quote PastQuote) Usable() bool {
	return quote.AreaMilli >= minEstimateAreaMilli && Total(quote.Items)-quote.Discount > 0
}

type tradeNet struct {
	name string
	net  int64
}

func (quote PastQuote) netByTrade() []tradeNet {
	subtotal := Total(quote.Items)
	trades := []tradeNet{}
	positions := map[string]int{}
	for _, item := range quote.Items {
		name := strings.TrimSpace(item.Trade)
		if name == "" {
			name = EstimateOtherTrade
		}
		key := TradeKey(name)
		position, known := positions[key]
		if !known {
			position = len(trades)
			positions[key] = position
			trades = append(trades, tradeNet{name: name})
		}
		trades[position].net += item.Amount()
	}
	net := trades[:0]
	for _, trade := range trades {
		if trade.net <= 0 {
			continue
		}
		trade.net = shareOf(trade.net, subtotal-quote.Discount, subtotal)
		if trade.net > 0 {
			net = append(net, trade)
		}
	}
	return net
}

func shareOf(amount, part, whole int64) int64 {
	product := new(big.Int).Mul(big.NewInt(amount), big.NewInt(part))
	product.Add(product, big.NewInt(whole/2))
	return product.Quo(product, big.NewInt(whole)).Int64()
}

func estimateRange(rates []int64, basis EstimateBasis) (low, high int64) {
	sorted := slices.Sorted(slices.Values(rates))
	quartiles := estimateQuartiles[basis.Level]
	low = roundDiv(quartile(sorted, quartiles[0])*basis.AreaMilli, quantityScale)
	high = roundDiv(quartile(sorted, quartiles[1])*basis.AreaMilli, quantityScale)
	return min(RoundEstimateLow(low), MaxEstimateAmount), min(RoundEstimateHigh(high), MaxEstimateAmount)
}

func quartile(sorted []int64, k int) int64 {
	position := (len(sorted) - 1) * k
	index, rest := position/4, int64(position%4)
	if rest == 0 {
		return sorted[index]
	}
	return sorted[index] + roundDiv((sorted[index+1]-sorted[index])*rest, 4)
}

func estimateStep(amount int64) int64 {
	switch {
	case amount < 100_000:
		return 1_000
	case amount < 1_000_000:
		return 5_000
	}
	return 10_000
}

func RoundEstimateLow(amount int64) int64 {
	if amount <= 0 {
		return 0
	}
	step := estimateStep(amount)
	return max(amount/step*step, step)
}

func RoundEstimateHigh(amount int64) int64 {
	if amount <= 0 {
		return 0
	}
	step := estimateStep(amount)
	return (amount + step - 1) / step * step
}

func ScaleEstimate(amounts EstimateRange, fromAreaMilli, toAreaMilli int64) EstimateRange {
	if fromAreaMilli == toAreaMilli {
		return amounts
	}
	if fromAreaMilli <= 0 || toAreaMilli <= 0 {
		return EstimateRange{}
	}
	return EstimateRange{
		Low:  min(RoundEstimateLow(roundDiv(amounts.Low*toAreaMilli, fromAreaMilli)), MaxEstimateAmount),
		High: min(RoundEstimateHigh(roundDiv(amounts.High*toAreaMilli, fromAreaMilli)), MaxEstimateAmount),
	}
}

type EstimateRange struct {
	Low  int64 `json:"low"`
	High int64 `json:"high"`
}

func (amounts EstimateRange) Priced() bool {
	return amounts.Low > 0 && amounts.High >= amounts.Low
}

type EstimateAmounts struct {
	Subtotal EstimateRange
	Tax      EstimateRange
	Total    EstimateRange
}

func EstimateAmountsOf(lines []EstimateRange, taxPercent int) EstimateAmounts {
	var amounts EstimateAmounts
	for _, line := range lines {
		if !line.Priced() {
			continue
		}
		amounts.Subtotal.Low += line.Low
		amounts.Subtotal.High += line.High
	}
	amounts.Tax = EstimateRange{Low: Tax(amounts.Subtotal.Low, taxPercent), High: Tax(amounts.Subtotal.High, taxPercent)}
	amounts.Total = EstimateRange{Low: amounts.Subtotal.Low + amounts.Tax.Low, High: amounts.Subtotal.High + amounts.Tax.High}
	return amounts
}
