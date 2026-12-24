package domain

import (
	"slices"
	"strings"
)

const (
	MaxQuoteExclusions      = 40
	MaxQuoteExclusionLength = 60
	MaxPastExclusions       = 30
)

type PastExclusion struct {
	Text   string `json:"text"`
	Quotes int    `json:"quotes"`
}

func NormalizeExclusions(lines []string) []string {
	kept := make([]string, 0, len(lines))
	seen := map[string]bool{}
	for _, line := range lines {
		text := strings.Join(strings.Fields(line), " ")
		key := foldLine(text)
		if key == "" || seen[key] {
			continue
		}
		seen[key] = true
		kept = append(kept, text)
	}
	return kept
}

func PastExclusionsOf(newestFirst []QuotedCase) []PastExclusion {
	found := []PastExclusion{}
	positions := map[string]int{}
	for _, quote := range newestFirst {
		for _, text := range NormalizeExclusions(quote.Exclusions) {
			key := foldLine(text)
			if position, ok := positions[key]; ok {
				found[position].Quotes++
				continue
			}
			positions[key] = len(found)
			found = append(found, PastExclusion{Text: text, Quotes: 1})
		}
	}
	slices.SortStableFunc(found, func(a, b PastExclusion) int { return b.Quotes - a.Quotes })
	return found[:min(len(found), MaxPastExclusions)]
}

func foldLine(text string) string {
	return strings.ToLower(strings.Join(strings.Fields(text), ""))
}
