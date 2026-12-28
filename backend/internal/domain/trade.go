package domain

import (
	"strings"
	"unicode"
)

var tradeSuffixes = []string{"工程", "工班", "師傅", "師", "工", "類"}

var tradeAliases = map[string]string{
	"水電配管": "水電",
	"漆":    "油漆",
	"木":    "木作",
	"泥":    "泥作",
	"泥水":   "泥作",
	"土水":   "泥作",
	"系統家具": "系統櫃",
	"系統傢俱": "系統櫃",
	"窗":    "鋁窗",
	"鋁門窗":  "鋁窗",
	"打除":   "拆除",
}

func TradeKey(trade string) string {
	key := trade
	if !alreadyPlain(trade) {
		key = strings.ToLower(strings.Join(strings.Fields(halfWidth(trade)), " "))
	}
	for {
		stripped := stripTradeSuffix(key)
		if stripped == key {
			break
		}
		key = stripped
	}
	if alias, ok := tradeAliases[key]; ok {
		return alias
	}
	return key
}

func alreadyPlain(text string) bool {
	for _, r := range text {
		chinese := r >= '\u4E00' && r <= '\u9FFF'
		lowerOrDigit := r >= 'a' && r <= 'z' || r >= '0' && r <= '9'
		if !chinese && !lowerOrDigit {
			return false
		}
	}
	return true
}

func SameTrade(a, b string) bool {
	key := TradeKey(a)
	return key != "" && key == TradeKey(b)
}

func stripTradeSuffix(key string) string {
	for _, suffix := range tradeSuffixes {
		if rest, ok := strings.CutSuffix(key, suffix); ok {
			if rest = strings.TrimSpace(rest); rest != "" {
				return rest
			}
		}
	}
	return key
}

func halfWidth(text string) string {
	return strings.Map(func(r rune) rune {
		switch {
		case r == '\u3000':
			return ' '
		case r >= '\uFF01' && r <= '\uFF5E':
			return r - 0xFEE0
		case unicode.IsSpace(r):
			return ' '
		}
		return r
	}, text)
}
