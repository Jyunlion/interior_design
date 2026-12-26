package domain

import "strings"

type LaterItem struct {
	Key         string   `json:"key"`
	Left        int      `json:"left"`
	Item        LineItem `json:"item"`
	Batch       string   `json:"batch"`
	TaxRate     int      `json:"taxRate"`
	PostponedAt string   `json:"postponedAt"`
}

type LaterState int

const (
	LaterWaiting LaterState = iota
	LaterBackInQuote
	LaterUsed
)

type LaterOutcome struct {
	State LaterState
	Use   int
}

type laterName struct{ trade, name, space string }

func laterNameOf(item LineItem) laterName {
	return laterName{trade: TradeKey(item.Trade), name: strings.Join(strings.Fields(item.Name), " "), space: ItemSpace(item.Space)}
}

func LaterOutcomes(items []LaterItem, quote, uses []LineItem) []LaterOutcome {
	quoted := map[laterName]int{}
	for _, item := range quote {
		quoted[laterNameOf(item)]++
	}
	used := map[laterName][]int{}
	for i, item := range uses {
		used[laterNameOf(item)] = append(used[laterNameOf(item)], i)
	}
	type place struct {
		batch string
		name  laterName
	}
	together := map[place]int{}
	outcomes := make([]LaterOutcome, len(items))
	for i, item := range items {
		at := place{batch: item.Batch, name: laterNameOf(item.Item)}
		if quoted[at.name] > item.Left+together[at] {
			outcomes[i].State = LaterBackInQuote
		}
		together[at]++
	}
	for i, item := range items {
		name := laterNameOf(item.Item)
		if outcomes[i].State == LaterWaiting && len(used[name]) > 0 {
			outcomes[i] = LaterOutcome{State: LaterUsed, Use: used[name][0]}
			used[name] = used[name][1:]
		}
	}
	return outcomes
}
