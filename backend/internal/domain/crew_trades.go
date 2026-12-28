package domain

import (
	"cmp"
	"slices"
	"strings"
)

var officeWorkWords = []string{"設計", "管理", "監工", "監造", "稅", "保險", "規費", "審查", "折扣", "優惠", "折讓", "雜項", "雜支", "其他"}

func TradeNeedsCrew(trade string) bool {
	return TradeKey(trade) != "" && !slices.ContainsFunc(officeWorkWords, func(word string) bool { return strings.Contains(trade, word) })
}

var ownFeeWords = []string{"設計", "管理", "監工", "監造", "稅", "折扣", "優惠", "折讓"}

func TradeIsOwnFee(trade string) bool {
	return slices.ContainsFunc(ownFeeWords, func(word string) bool { return strings.Contains(trade, word) })
}

type AgreedTrade struct {
	Trade    string
	Net      int64
	Deducted bool

	ChangeOrderNumber int64
	AgreedAt          string
	InWorkOrder       bool
	NoVisitFor        []string
}

type ScheduledTrade struct {
	Trade  string
	DoneAt string
}

type TradeToSchedule struct {
	Trade        string  `json:"trade"`
	ChangeOrders []int64 `json:"changeOrders"`
}

type tradeVisits map[string]string

const stillWorking = "~"

func visitsByTrade(scheduled []ScheduledTrade) tradeVisits {
	visits := tradeVisits{}
	for _, visit := range scheduled {
		until := cmp.Or(visit.DoneAt, stillWorking)
		for _, part := range SplitTrades(visit.Trade) {
			key := TradeKey(part)
			visits[key] = max(visits[key], until)
		}
	}
	return visits
}

func (visits tradeVisits) cover(key string, line AgreedTrade) bool {
	if slices.Contains(line.NoVisitFor, key) {
		return true
	}
	until := visits[key]
	if until == "" {
		return false
	}
	return line.InWorkOrder || line.ChangeOrderNumber == 0 || until >= line.AgreedAt
}

func TradesToSchedule(agreed []AgreedTrade, scheduled []ScheduledTrade) []TradeToSchedule {
	visits := visitsByTrade(scheduled)
	type work struct {
		TradeToSchedule
		net  int64
		left bool
	}
	totals := map[string]*work{}
	keys := []string{}
	for _, line := range agreed {
		for _, part := range SplitTrades(line.Trade) {
			key := TradeKey(part)
			if !TradeNeedsCrew(part) || visits.cover(key, line) {
				continue
			}
			if totals[key] == nil {
				totals[key] = &work{TradeToSchedule: TradeToSchedule{Trade: part}}
				keys = append(keys, key)
			}
			total := totals[key]
			total.net += line.Net
			if line.Deducted && total.net <= 0 {
				total.net, total.left, total.ChangeOrders = 0, false, nil
				continue
			}
			total.left = true
			if visits[key] != "" && (line.Net > 0 || !line.Deducted) && !slices.Contains(total.ChangeOrders, line.ChangeOrderNumber) {
				total.ChangeOrders = append(total.ChangeOrders, line.ChangeOrderNumber)
			}
		}
	}
	left := []TradeToSchedule{}
	for _, key := range keys {
		if total := totals[key]; total.left {
			left = append(left, total.TradeToSchedule)
		}
	}
	return left
}

func AddedAfterDone(trades []TradeToSchedule) []TradeToSchedule {
	return slices.DeleteFunc(slices.Clone(trades), func(trade TradeToSchedule) bool { return len(trade.ChangeOrders) == 0 })
}
