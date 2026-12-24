package domain

import (
	"cmp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	UsualMinQuotes = 3
	UsualMaxQuotes = 20
)

const (
	usualShareNumerator   = 2
	usualShareDenominator = 3
	minItemKeyRunes       = 2
)

type QuotedCase struct {
	QuoteID    int64
	HouseType  string
	Exclusions []string
}

type UsualItem struct {
	Key           string `json:"key"`
	Trade         string `json:"trade"`
	Name          string `json:"name"`
	Unit          string `json:"unit"`
	Quotes        int    `json:"quotes"`
	LastUnitPrice int64  `json:"lastUnitPrice"`
}

type UsualTrade struct {
	Key    string    `json:"key"`
	Trade  string    `json:"trade"`
	Quotes int       `json:"quotes"`
	Top    UsualItem `json:"top"`
}

type UsualQuoteItems struct {
	Trades []UsualTrade
	Items  []UsualItem
}

func SimilarQuotes(newestFirst []QuotedCase, houseType string) (quotes []QuotedCase, sameHouseType bool) {
	same := []QuotedCase{}
	for _, quote := range newestFirst {
		if houseType != "" && quote.HouseType == houseType {
			same = append(same, quote)
		}
	}
	if len(same) >= UsualMinQuotes {
		return same[:min(len(same), UsualMaxQuotes)], true
	}
	return newestFirst[:min(len(newestFirst), UsualMaxQuotes)], false
}

type usualTally struct {
	order []string
	items map[string]*UsualItem
}

func (tally *usualTally) count(key string, line LineItem, counted map[string]bool) {
	item, known := tally.items[key]
	if !known {
		item = &UsualItem{Key: key, Trade: strings.TrimSpace(line.Trade), Name: strings.TrimSpace(line.Name), Unit: strings.TrimSpace(line.Unit)}
		tally.items[key] = item
		tally.order = append(tally.order, key)
	}
	if !counted[key] {
		counted[key] = true
		item.Quotes++
	}
	if item.LastUnitPrice == 0 && line.UnitPrice > 0 {
		item.LastUnitPrice, item.Unit = line.UnitPrice, strings.TrimSpace(line.Unit)
	}
}

func (tally *usualTally) ranked() []UsualItem {
	items := make([]UsualItem, len(tally.order))
	for i, key := range tally.order {
		items[i] = *tally.items[key]
	}
	slices.SortStableFunc(items, func(a, b UsualItem) int { return cmp.Compare(b.Quotes, a.Quotes) })
	return items
}

func UsualItemsOf(newestFirst [][]LineItem) UsualQuoteItems {
	usual := UsualQuoteItems{Trades: []UsualTrade{}, Items: []UsualItem{}}
	if len(newestFirst) < UsualMinQuotes {
		return usual
	}
	items, trades := usualTally{items: map[string]*UsualItem{}}, usualTally{items: map[string]*UsualItem{}}
	for _, lines := range newestFirst {
		countedItems, countedTrades := map[string]bool{}, map[string]bool{}
		for _, line := range lines {
			key := ItemNameKey(line.Name)
			if key == "" || line.QuantityMilli <= 0 || isDesignFeeLine(line) {
				continue
			}
			items.count(key, line, countedItems)
			if trade := TradeKey(line.Trade); trade != "" {
				trades.count(trade, line, countedTrades)
			}
		}
	}
	ranked := items.ranked()
	for _, item := range ranked {
		if usuallyQuoted(item.Quotes, len(newestFirst)) {
			usual.Items = append(usual.Items, item)
		}
	}
	for _, trade := range trades.ranked() {
		if !usuallyQuoted(trade.Quotes, len(newestFirst)) {
			continue
		}
		top := slices.IndexFunc(ranked, func(item UsualItem) bool { return TradeKey(item.Trade) == trade.Key })
		if top >= 0 {
			usual.Trades = append(usual.Trades, UsualTrade{Key: trade.Key, Trade: trade.Trade, Quotes: trade.Quotes, Top: ranked[top]})
		}
	}
	return usual
}

func usuallyQuoted(quotes, total int) bool {
	return quotes*usualShareDenominator >= total*usualShareNumerator
}

func isDesignFeeLine(line LineItem) bool {
	trade := TradeKey(line.Trade)
	return trade == "設計" || trade == "設計費" || strings.Contains(line.Name, "設計費")
}

var (
	itemNamePrefixes = []string{"全室", "全屋", "全戶"}
	itemNameSuffixes = []string{"費用", "費", "工程"}
)

func ItemNameKey(name string) string {
	text := strings.ToLower(halfWidth(name))
	key := lettersAndDigits(withoutParentheses(text))
	if key == "" {
		key = lettersAndDigits(text)
	}
	for _, prefix := range itemNamePrefixes {
		key = trimmedKey(key, strings.TrimPrefix(key, prefix))
	}
	for _, suffix := range itemNameSuffixes {
		key = trimmedKey(key, strings.TrimSuffix(key, suffix))
	}
	return key
}

func trimmedKey(key, trimmed string) string {
	if utf8.RuneCountInString(trimmed) < minItemKeyRunes {
		return key
	}
	return trimmed
}

func withoutParentheses(text string) string {
	for {
		start := strings.IndexByte(text, '(')
		if start < 0 {
			return text
		}
		length := strings.IndexByte(text[start:], ')')
		if length < 0 {
			return text
		}
		text = text[:start] + text[start+length+1:]
	}
}

func lettersAndDigits(text string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsNumber(r) {
			return r
		}
		return -1
	}, text)
}
