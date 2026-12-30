package domain

import (
	"regexp"
	"strconv"
	"strings"
)

type SpokenCost struct {
	Amount        int64
	Unit          string
	QuantityMilli int64
}

const (
	lumpSumUnit   = "式"
	namedNumber   = `(` + spokenNumeral + `*[\d一二三四五六七八九十兩]` + spokenNumeral + `*[kK]?)`
	maxSpokenCost = 100_000_000
)

var (
	firstNamedNumber = regexp.MustCompile(namedNumber)
	costPerUnit      = regexp.MustCompile(`[一每](` + pricedUnit + `)\s*` + namedNumber)
	costOverUnit     = regexp.MustCompile(namedNumber + `\s*(?:元|圓|塊錢|塊)?\s*(?:[/／]|[一每])\s*(` + pricedUnit + `)`)
	sumsUp           = regexp.MustCompile(`(?:總共|一共|共|總計|合計)[^\d]*$`)
)

var spokenDigits = map[rune]int64{'零': 0, '〇': 0, '一': 1, '二': 2, '兩': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9}

var spokenScales = map[rune]int64{'十': 10, '百': 100, '千': 1000, '仟': 1000, 'k': 1000, 'K': 1000}

func SpokenCostIn(text string) (SpokenCost, bool) {
	var named, summed []SpokenCost
	rest := []string{}
	for _, clause := range spokenClause.FindAllString(groupedThousands.ReplaceAllString(text, "$1$2"), -1) {
		at := spokenAmount.FindStringIndex(withoutLookalikes(clause))
		if at == nil {
			rest = append(rest, clause)
			continue
		}
		cost, ok := costIn(clause, at[0])
		if !ok {
			return SpokenCost{}, false
		}
		named = append(named, cost)
		if sumsUp.MatchString(clause[:at[0]]) {
			summed = append(summed, cost)
		}
	}
	if len(summed) == 1 {
		return summed[0], true
	}
	if len(named) != 1 {
		return SpokenCost{}, false
	}
	if named[0].Unit != lumpSumUnit {
		named[0].QuantityMilli = spokenQuantity(strings.Join(rest, "，"), named[0].Unit)
	}
	return named[0], true
}

func costIn(clause string, from int) (SpokenCost, bool) {
	number, unit := "", lumpSumUnit
	if found := costOverUnit.FindStringSubmatch(clause); found != nil {
		number, unit = found[1], found[2]
	} else if found := costPerUnit.FindStringSubmatch(clause); found != nil {
		unit, number = found[1], found[2]
	} else {
		number = firstNamedNumber.FindString(strings.ReplaceAll(clause[from:], " ", ""))
	}
	amount := spokenValue(number)
	return SpokenCost{Amount: amount, Unit: unit, QuantityMilli: 1000}, amount > 0 && amount <= maxSpokenCost
}

func spokenQuantity(text, unit string) int64 {
	found := regexp.MustCompile(namedNumber+`\s*`+regexp.QuoteMeta(unit)).FindAllStringSubmatch(text, -1)
	if len(found) != 1 {
		return 0
	}
	return spokenValue(found[0][1]) * 1000
}

func spokenValue(text string) int64 {
	var total, section, digits, scale int64
	pending, afterZero := false, false
	runes := []rune(text)
	for i := 0; i < len(runes); i++ {
		symbol := runes[i]
		if symbol >= '0' && symbol <= '9' {
			end := i
			for end < len(runes) && (runes[end] >= '0' && runes[end] <= '9' || runes[end] == '.') {
				end++
			}
			written, err := strconv.ParseFloat(string(runes[i:end]), 64)
			if err != nil || written > maxSpokenCost {
				return 0
			}
			digits, pending = int64(written*1000+0.5), true
			i = end - 1
			continue
		}
		if digit, ok := spokenDigits[symbol]; ok {
			digits, pending, afterZero = digit*1000, digit > 0, digit == 0
			continue
		}
		if symbol == '萬' {
			total, section, digits, pending, scale, afterZero = (section*1000+digits)*10, 0, 0, false, 10_000, false
			continue
		}
		size, ok := spokenScales[symbol]
		if !ok {
			return 0
		}
		if !pending {
			digits = 1000
		}
		section, digits, pending, scale, afterZero = section+digits*size/1000, 0, false, size, false
	}
	if pending && scale >= 100 && digits < 10_000 && !afterZero {
		return total + section + digits*scale/10_000
	}
	return total + section + digits/1000
}
