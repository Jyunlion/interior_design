package domain

import (
	"slices"
	"strings"
)

var officeWorkWords = []string{"設計", "管理", "監工", "監造", "稅", "保險", "規費", "審查", "折扣", "優惠", "折讓", "雜項", "雜支", "其他"}

func TradeNeedsCrew(trade string) bool {
	return TradeKey(trade) != "" && !slices.ContainsFunc(officeWorkWords, func(word string) bool { return strings.Contains(trade, word) })
}

type AgreedTrade struct {
	Trade    string
	Net      int64
	Deducted bool
}

func UnscheduledTrades(agreed []AgreedTrade, scheduled []string) []string {
	covered := map[string]bool{}
	for _, trade := range scheduled {
		for _, part := range SplitTrades(trade) {
			covered[TradeKey(part)] = true
		}
	}
	type work struct {
		name     string
		net      int64
		deducted bool
	}
	totals := map[string]*work{}
	keys := []string{}
	for _, line := range agreed {
		for _, part := range SplitTrades(line.Trade) {
			key := TradeKey(part)
			if covered[key] || !TradeNeedsCrew(part) {
				continue
			}
			if totals[key] == nil {
				totals[key] = &work{name: part}
				keys = append(keys, key)
			}
			totals[key].net += line.Net
			totals[key].deducted = totals[key].deducted || line.Deducted
		}
	}
	left := []string{}
	for _, key := range keys {
		if total := totals[key]; !total.deducted || total.net > 0 {
			left = append(left, total.name)
		}
	}
	return left
}
