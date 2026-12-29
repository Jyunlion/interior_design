package domain

import (
	"regexp"
	"strings"
	"unicode/utf8"
)

const (
	spokenNumeral     = `[\d.零〇一二三四五六七八九十兩百千仟萬]`
	pricedUnit        = `[工天日坪尺才米間個支組處樘式車趟人]`
	beforeAmount      = `(?:追加|加價|加收|多收|補貼|補|加|收|算|要|報)`
	minKeptBeforeCost = 4
)

var (
	spokenAmount = regexp.MustCompile(strings.Join([]string{
		`(?:NT\s?\$?|\$)\s*\d`,
		spokenNumeral + `+\s*(?:元|圓|塊錢)`,
		spokenNumeral + `+\s*塊(?:$|[^磚磁板石玻木片布地])`,
		`[\d.一二三四五六七八九十兩]+\s*(?:[千仟萬]|[kK])(?:$|[^瓦瓩A-Za-z\d.])`,
		`[\d一二三四五六七八九十兩]\s*[千仟萬]\s*\d(?:$|[^\d瓦瓩A-Za-z.])`,
		beforeAmount + `\s*\d{3,}(?:$|[^\d\s.公米尺寸片個組支顆坪塊條根張處伏瓦流號月年天度cmkvwCMKVW%％])\s*`,
		beforeAmount + `\s*\d{3,}\s*$`,
		`[一每]` + pricedUnit + `\s*\d{3,}(?:\s*$|[^\d\s.公米尺寸片個組支顆坪塊條根張處伏瓦流號月年天度cmkvwCMKVW%％])`,
		`\d{3,}\s*(?:[/／]|[一每])\s*` + pricedUnit,
	}, "|"))
	leadsToAmount    = regexp.MustCompile(`(?:追加|加價|加收|多收|補貼|補|加|收|算|要|需要|需|報|報價|工錢|工資|費用|價錢|師傅|另外|再|多|大概|大約|約|差不多|總共|共|一共|是|\s)+$`)
	notMoney         = regexp.MustCompile(`[A-Za-z][A-Za-z\d]*\d[kK]|\d{4,}\s*[kK]|[48][kK]\s*(?:電視|螢幕|畫質|投影|攝影|監視)`)
	groupedThousands = regexp.MustCompile(`(\d),(\d{3})`)
	spokenClause     = regexp.MustCompile(`([^，,。！？!?；;、]*)([，,。！？!?；;、]*)`)
	endsAsking       = regexp.MustCompile(`[嗎呢吧]\s*$`)
)

func WithoutAmounts(text string) string {
	kept := []string{}
	changed := false
	for line := range strings.SplitSeq(text, "\n") {
		told, found := lineWithoutAmounts(line)
		if !found {
			told = line
		}
		changed = changed || found
		if strings.TrimSpace(told) != "" {
			kept = append(kept, told)
		}
	}
	if !changed {
		return text
	}
	return strings.Join(kept, "\n")
}

func withoutLookalikes(text string) string {
	return notMoney.ReplaceAllStringFunc(text, func(word string) string {
		if strings.HasPrefix(strings.ToUpper(word), "NT") {
			return word
		}
		return strings.Repeat("x", len(word))
	})
}

func lineWithoutAmounts(line string) (string, bool) {
	var kept strings.Builder
	found, dropped := false, false
	for _, clause := range spokenClause.FindAllStringSubmatch(groupedThousands.ReplaceAllString(line, "$1$2"), -1) {
		text, end := clause[1], clause[2]
		if at := spokenAmount.FindStringIndex(withoutLookalikes(text)); at != nil {
			found, dropped = true, true
			if before := leadsToAmount.ReplaceAllString(text[:at[0]], ""); utf8.RuneCountInString(strings.TrimSpace(before)) >= minKeptBeforeCost {
				kept.WriteString(before + "，")
			}
			continue
		}
		asking := strings.ContainsAny(end, "？?") || endsAsking.MatchString(text)
		dropped = dropped && asking
		if !dropped {
			kept.WriteString(text + end)
		}
	}
	return strings.TrimRight(kept.String(), "，,、；; \t"), found
}
