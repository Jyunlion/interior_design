package domain

import (
	"slices"
	"strings"
)

var laborOnlyTrades = []string{"保護", "拆除", "清潔", "細清", "粗清", "清運", "搬運", "垃圾"}

func needsMaterials(trade string) bool {
	return !slices.ContainsFunc(laborOnlyTrades, func(keyword string) bool { return strings.Contains(trade, keyword) })
}

type tradeMaterials struct {
	laborOnly       bool
	included        bool
	recorded        bool
	pricedLines     map[string]bool
	otherCostedLine bool
}

type materialLedger map[string]*tradeMaterials

func (l materialLedger) of(trade string) *tradeMaterials {
	key := TradeKey(trade)
	if l[key] == nil {
		l[key] = &tradeMaterials{pricedLines: map[string]bool{}}
	}
	return l[key]
}

func materialLedgerOf(input CaseProfitInput) materialLedger {
	ledger := materialLedger{}
	labor := map[string]map[string]bool{}
	addLabor := func(trade, crew string) {
		key := TradeKey(trade)
		if labor[key] == nil {
			labor[key] = map[string]bool{}
		}
		labor[key][crew] = true
	}
	for _, crew := range input.Crews {
		addLabor(crew.Trade, crew.Crew)
		if crew.LaborOnly != nil {
			trade := ledger.of(crew.Trade)
			trade.laborOnly = trade.laborOnly || *crew.LaborOnly
			trade.included = trade.included || !*crew.LaborOnly
		}
	}
	for _, price := range input.LaborOnlyPrices {
		addLabor(price.Trade, price.Crew)
		trade := ledger.of(price.Trade)
		for _, line := range price.Lines {
			trade.pricedLines[compactText(line)] = true
		}
	}
	for _, item := range input.Quote.Items {
		if trade := ledger.of(item.Trade); item.UnitCost > 0 && !trade.pricedLines[compactText(item.Name)] {
			trade.otherCostedLine = true
		}
	}
	for _, expense := range input.Expenses {
		if expense.Material || (expense.AssignmentID == 0 && !labor[TradeKey(expense.Trade)][expense.Payee]) {
			ledger.of(expense.Trade).recorded = true
		}
	}
	for _, trade := range input.AdvancedTrades {
		ledger.of(trade).recorded = true
	}
	return ledger
}

func (l materialLedger) mark(trade *TradeProfit) {
	materials := l.of(trade.Trade)
	priced := len(materials.pricedLines) > 0
	laborOnly := materials.laborOnly || (priced && !materials.included)
	inEstimate := !trade.fromSpentOrPay && (!priced || materials.otherCostedLine)
	trade.MaterialsExcluded = laborOnly && !materials.recorded && !inEstimate && trade.Cost > 0 && needsMaterials(trade.Trade)
	trade.MaterialsMissing = trade.MaterialsExcluded || (trade.OpenOrders > 0 && trade.Cost > 0 && trade.fromSpentOrPay)
}
