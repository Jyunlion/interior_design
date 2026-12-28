package domain

import (
	"cmp"
	"math"
	"slices"
)

type CaseShape struct {
	AreaPing  float64
	HouseType string
	Trades    []string
}

const (
	unknownAreaDistance  = 0.7
	otherHouseDistance   = 0.3
	unknownHouseDistance = 0.15
	otherWorkDistance    = 0.3
)

func RankBySimilarity(target CaseShape, newestFirst []CaseShape) []int {
	order := make([]int, len(newestFirst))
	for i := range order {
		order[i] = i
	}
	slices.SortStableFunc(order, func(a, b int) int {
		return cmp.Compare(shapeDistance(target, newestFirst[a]), shapeDistance(target, newestFirst[b]))
	})
	ranks := make([]int, len(order))
	for rank, i := range order {
		ranks[i] = rank + 1
	}
	return ranks
}

func shapeDistance(target, past CaseShape) float64 {
	distance := 0.0
	if target.AreaPing > 0 {
		if past.AreaPing > 0 {
			distance += math.Abs(math.Log(past.AreaPing / target.AreaPing))
		} else {
			distance += unknownAreaDistance
		}
	}
	if target.HouseType != "" && past.HouseType != target.HouseType {
		if past.HouseType == "" {
			distance += unknownHouseDistance
		} else {
			distance += otherHouseDistance
		}
	}
	return distance + otherWorkDistance*unlikeTrades(target.Trades, past.Trades)
}

func unlikeTrades(target, past []string) float64 {
	wanted, done := tradeSet(target), tradeSet(past)
	if len(wanted) == 0 {
		return 0
	}
	shared := 0
	for trade := range wanted {
		if done[trade] {
			shared++
		}
	}
	return 1 - float64(shared)/float64(len(wanted)+len(done)-shared)
}

func tradeSet(trades []string) map[string]bool {
	set := map[string]bool{}
	for _, trade := range trades {
		if key := TradeKey(trade); key != "" {
			set[key] = true
		}
	}
	return set
}
