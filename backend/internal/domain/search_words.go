package domain

import (
	"maps"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

type AskKind string

const (
	AskSpace    AskKind = "space"
	AskTrade    AskKind = "trade"
	AskQuote    AskKind = "quote"
	AskPayment  AskKind = "payment"
	AskProgress AskKind = "progress"
	AskHistory  AskKind = "history"
	AskLookback AskKind = "lookback"
	AskMoveIn   AskKind = "move_in"
)

type SearchAsk struct {
	Kind AskKind
	Word string
}

var (
	askWords = map[AskKind][]string{
		AskQuote:    {"報價單", "報價", "估價單", "估價"},
		AskPayment:  {"請款單", "請款", "付款", "收款", "匯款", "款項", "尾款", "帳務"},
		AskProgress: {"進度連結", "進度頁", "進度", "連結"},
		AskLookback: {"結案檢討", "檢討", "賺多少", "報太少", "報少了", "超支", "多花多少"},
		AskHistory:  {"確認紀錄", "簽名紀錄", "誰確認過", "誰簽過", "簽名", "確認過", "簽過", "同意過"},
		AskMoveIn:   slices.Concat(slices.Collect(maps.Values(moveInWords))...),
	}
	askTrades = []string{"保護工程", "拆除", "水電", "泥作", "防水", "木作", "油漆", "系統櫃", "系統家具", "空調", "冷氣", "鋁窗", "清潔", "廚具", "玻璃", "鐵工", "弱電"}
)

func AskOf(term string) (SearchAsk, bool) {
	for kind, words := range askWords {
		if slices.Contains(words, term) {
			return SearchAsk{Kind: kind, Word: term}, true
		}
	}
	if slices.ContainsFunc(askTrades, func(trade string) bool { return SameTrade(trade, term) }) {
		return SearchAsk{Kind: AskTrade, Word: term}, true
	}
	key := SpaceKey(term)
	if IsWholeHome(strings.TrimSpace(term)) || slices.Contains(commonRooms, key) || endsAsRoom(key) {
		return SearchAsk{Kind: AskSpace, Word: term}, true
	}
	return SearchAsk{}, false
}

func SplitAsk(term string) (string, SearchAsk, bool) {
	words := append(slices.Clone(commonRooms), askTrades...)
	for _, kind := range []AskKind{AskQuote, AskPayment, AskProgress, AskHistory, AskLookback, AskMoveIn} {
		words = append(words, askWords[kind]...)
	}
	slices.SortStableFunc(words, func(a, b string) int { return utf8.RuneCountInString(b) - utf8.RuneCountInString(a) })
	plain := spaceSpellings.Replace(term)
	for _, word := range words {
		for _, cut := range []func(string, string) (string, bool){strings.CutSuffix, strings.CutPrefix} {
			if rest, found := cut(plain, word); found && rest != "" {
				if ask, known := AskOf(word); known {
					return rest, ask, true
				}
			}
		}
	}
	return "", SearchAsk{}, false
}

func holdsWhole(text, piece string) bool {
	first, _ := utf8.DecodeRuneInString(piece)
	last, _ := utf8.DecodeLastRuneInString(piece)
	for from := 0; from <= len(text); {
		at := strings.Index(text[from:], piece)
		if at < 0 {
			return false
		}
		at += from
		before, _ := utf8.DecodeLastRuneInString(text[:at])
		after, _ := utf8.DecodeRuneInString(text[at+len(piece):])
		if (!unicode.IsDigit(first) || !unicode.IsDigit(before)) && (!unicode.IsDigit(last) || !unicode.IsDigit(after)) {
			return true
		}
		_, size := utf8.DecodeRuneInString(text[at:])
		from = at + size
	}
	return false
}

func atDigitEdges(term string) []string {
	pieces := []string{}
	wasDigit := false
	for i, r := range term {
		if i == 0 || unicode.IsDigit(r) != wasDigit {
			pieces = append(pieces, "")
		}
		pieces[len(pieces)-1] += string(r)
		wasDigit = unicode.IsDigit(r)
	}
	return pieces
}

type NameMatch int

const (
	NameMissing NameMatch = iota
	NameInPieces
	NameWritten
)

func MatchName(text, term string) NameMatch {
	text, term = strings.ToLower(text), strings.ToLower(term)
	if term == "" {
		return NameMissing
	}
	if holdsWhole(text, term) {
		return NameWritten
	}
	pieces := atDigitEdges(term)
	if len(pieces) > 1 && !slices.ContainsFunc(pieces, func(piece string) bool { return !holdsWhole(text, piece) }) {
		return NameInPieces
	}
	return NameMissing
}

func PhoneOf(term string) string {
	digits := strings.Map(func(r rune) rune {
		switch {
		case r >= '0' && r <= '9':
			return r
		case r >= '０' && r <= '９':
			return r - '０' + '0'
		case strings.ContainsRune("+-()－（）＋ ", r):
			return -1
		default:
			return 'x'
		}
	}, strings.TrimSpace(term))
	if strings.Contains(digits, "x") {
		return ""
	}
	if rest, foreign := strings.CutPrefix(digits, "886"); foreign && len(rest) >= 8 {
		return "0" + rest
	}
	return digits
}
