package domain

import "strings"

const tradeSeparators = "/、，,＋+&"

var pipeCoveringTrades = []string{"防水", "泥作", "磁磚", "貼磚", "石材", "輕隔間", "隔間", "木作", "天花板", "地板", "木地板", "系統櫃", "廚具", "油漆", "壁紙"}

var concealedCoveringTrades = map[string][]string{
	"防水":  {"泥作", "磁磚", "貼磚", "石材", "地板", "木地板"},
	"泥作":  {"泥作", "磁磚", "貼磚", "石材", "地板", "木地板"},
	"輕隔間": {"泥作", "磁磚", "貼磚", "石材", "木作", "系統櫃", "油漆", "壁紙"},
	"隔間":  {"泥作", "磁磚", "貼磚", "石材", "木作", "系統櫃", "油漆", "壁紙"},
	"木作":  {"系統櫃", "地板", "木地板", "油漆", "壁紙"},
}

func SplitTrades(trade string) []string {
	parts := strings.FieldsFunc(trade, func(r rune) bool { return strings.ContainsRune(tradeSeparators, r) })
	trades := make([]string, 0, len(parts))
	for _, part := range parts {
		if part = strings.TrimSpace(part); part != "" {
			trades = append(trades, part)
		}
	}
	return trades
}

func CoversConcealedWork(covering, concealed string) bool {
	for _, hidden := range SplitTrades(concealed) {
		covers, listed := concealedCoveringTrades[TradeKey(hidden)]
		if !listed {
			covers = pipeCoveringTrades
		}
		for _, next := range SplitTrades(covering) {
			if !listed && SameTrade(next, hidden) {
				continue
			}
			for _, cover := range covers {
				if SameTrade(next, cover) {
					return true
				}
			}
		}
	}
	return false
}
