package domain

import "regexp"

var asksExtraPay = regexp.MustCompile(`加[點些]?錢|加價|加工[錢資]|加收|追加|補[點些]?錢|補貼|補差價|補工[錢資]|貼工[錢資]|另計|另外算|另外收|多收|多算|多一?筆錢|要收錢`)

type ExtraPayAsk struct {
	Total int64
}

func ExtraCostOf(text string, amount int64) (SpokenCost, bool) {
	if amount > 0 {
		return SpokenCost{Amount: amount, Unit: lumpSumUnit, QuantityMilli: 1000}, true
	}
	return SpokenCostIn(text)
}

func ExtraPayAskOf(text string, amount int64) (ExtraPayAsk, bool) {
	if amount > 0 {
		return ExtraPayAsk{Total: amount}, true
	}
	return ExtraPayAskIn(text)
}

func ExtraPayAskIn(text string) (ExtraPayAsk, bool) {
	cost, named := SpokenCostIn(text)
	if named {
		return ExtraPayAsk{Total: cost.Amount * cost.QuantityMilli / 1000}, true
	}
	return ExtraPayAsk{}, asksExtraPay.MatchString(text)
}
