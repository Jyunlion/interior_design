package domain

import (
	"cmp"
	"math"
	"slices"
	"strings"
)

type tradeWork struct {
	keywords     []string
	amountPerDay int64
	minDays      int
	maxDays      int
}

var tradesInSiteOrder = []tradeWork{
	{keywords: []string{"保護"}, amountPerDay: 30_000, minDays: 1, maxDays: 2},
	{keywords: []string{"拆除"}, amountPerDay: 40_000, minDays: 2, maxDays: 8},
	{keywords: []string{"鋁窗", "窗戶"}, amountPerDay: 60_000, minDays: 1, maxDays: 5},
	{keywords: []string{"水電", "給排水", "配電", "弱電", "消防"}, amountPerDay: 25_000, minDays: 3, maxDays: 15},
	{keywords: []string{"空調", "冷氣"}, amountPerDay: 60_000, minDays: 2, maxDays: 5},
	{keywords: []string{"泥作", "磁磚", "砌磚", "粉光"}, amountPerDay: 18_000, minDays: 4, maxDays: 25},
	{keywords: []string{"防水"}, amountPerDay: 15_000, minDays: 2, maxDays: 6},
	{keywords: []string{"鐵件", "鐵工"}, amountPerDay: 40_000, minDays: 1, maxDays: 5},
	{keywords: []string{"木作", "天花板"}, amountPerDay: 25_000, minDays: 4, maxDays: 25},
	{keywords: []string{"油漆", "塗裝", "批土"}, amountPerDay: 15_000, minDays: 4, maxDays: 15},
	{keywords: []string{"系統"}, amountPerDay: 80_000, minDays: 2, maxDays: 7},
	{keywords: []string{"廚具"}, amountPerDay: 100_000, minDays: 1, maxDays: 3},
	{keywords: []string{"石材", "檯面"}, amountPerDay: 50_000, minDays: 1, maxDays: 3},
	{keywords: []string{"玻璃"}, amountPerDay: 40_000, minDays: 1, maxDays: 3},
	{keywords: []string{"衛浴", "衛生設備"}, amountPerDay: 60_000, minDays: 1, maxDays: 3},
	{keywords: []string{"地板"}, amountPerDay: 40_000, minDays: 1, maxDays: 5},
	{keywords: []string{"燈"}, amountPerDay: 30_000, minDays: 1, maxDays: 3},
	{keywords: []string{"電器", "家電"}, amountPerDay: 100_000, minDays: 1, maxDays: 2},
	{},
	{keywords: []string{"窗簾", "家具", "軟裝"}, amountPerDay: 100_000, minDays: 1, maxDays: 2},
	{keywords: []string{"清潔"}, amountPerDay: 20_000, minDays: 1, maxDays: 3},
}

var otherTradeWork = tradeWork{amountPerDay: 40_000, minDays: 1, maxDays: 5}

func tradeWorkOf(trade string) (int, tradeWork) {
	key := TradeKey(trade)
	place := slices.IndexFunc(tradesInSiteOrder, func(work tradeWork) bool {
		return slices.ContainsFunc(work.keywords, func(keyword string) bool { return strings.Contains(key, keyword) })
	})
	if place < 0 {
		return slices.IndexFunc(tradesInSiteOrder, func(work tradeWork) bool { return len(work.keywords) == 0 }), otherTradeWork
	}
	return place, tradesInSiteOrder[place]
}

func InSiteOrder(a, b string) int {
	first, _ := tradeWorkOf(a)
	second, _ := tradeWorkOf(b)
	return cmp.Compare(first, second)
}

func UsualTradeDays(trade string, amount int64) int {
	_, work := tradeWorkOf(trade)
	days := int(min((max(0, amount)+work.amountPerDay-1)/work.amountPerDay, int64(work.maxDays)))
	return max(work.minDays, days)
}

type PastTradeWork struct {
	Days       int
	Amount     int64
	FinishedOn string
}

const (
	pastWorksNeeded   = 2
	pastWorksCompared = 5
	similarAmount     = 2.5
)

func LearntTradeDays(past []PastTradeWork, amount int64) (days, works int) {
	difference := func(work PastTradeWork) float64 {
		if work.Amount <= 0 || amount <= 0 {
			return similarAmount
		}
		return math.Exp(math.Abs(math.Log(float64(work.Amount) / float64(amount))))
	}
	similar := slices.DeleteFunc(slices.Clone(past), func(work PastTradeWork) bool { return work.Days <= 0 || difference(work) > similarAmount })
	if len(similar) < pastWorksNeeded {
		return 0, 0
	}
	slices.SortStableFunc(similar, func(a, b PastTradeWork) int {
		return cmp.Or(cmp.Compare(difference(a), difference(b)), cmp.Compare(b.FinishedOn, a.FinishedOn))
	})
	similar = similar[:min(len(similar), pastWorksCompared)]
	slices.SortFunc(similar, func(a, b PastTradeWork) int { return cmp.Compare(a.Days, b.Days) })
	middle := len(similar) / 2
	if len(similar)%2 == 1 {
		return similar[middle].Days, len(similar)
	}
	return (similar[middle-1].Days + similar[middle].Days + 1) / 2, len(similar)
}
