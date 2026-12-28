package domain

import (
	"cmp"
	"regexp"
	"slices"
	"strings"
)

const alikeRatio = 0.5

type TextLineChange struct {
	Before string `json:"before"`
	After  string `json:"after"`
}

type TextLinesDiff struct {
	Added   []string         `json:"added"`
	Removed []string         `json:"removed"`
	Changed []TextLineChange `json:"changed"`
	Moved   []string         `json:"moved,omitempty"`
}

var (
	numberedLine  = regexp.MustCompile(`^(?:[(（]?(?:\d{1,2}|[一二三四五六七八九十]{1,3})[.．、)）]|[-•・*※])(?:\s+(\S.*)|([^\d\s].*))$`)
	excludingLine = regexp.MustCompile(`不包含|不包括|未包含|不含|未含`)
	exclusionGlue = regexp.MustCompile(`^(?:本報價|本工程|報價|工程)?(?:不包含|不包括|未包含|不含|未含)[\p{P}\p{Z}與和及]*$`)
)

func diffWording(previous, current QuoteSide) (terms, exclusions *TextLinesDiff) {
	termsBefore := textLines(previous.Terms)
	terms = diffTextLines(termsBefore, textLines(current.Terms))
	exclusions = diffTextLines(previous.Exclusions, current.Exclusions)
	markMovedFromTerms(terms, exclusions, termsBefore)
	return terms.unlessEmpty(), exclusions.unlessEmpty()
}

func (d *TextLinesDiff) unlessEmpty() *TextLinesDiff {
	if len(d.Added)+len(d.Removed)+len(d.Changed)+len(d.Moved) == 0 {
		return nil
	}
	return d
}

func textLines(text string) []string {
	lines := []string{}
	for line := range strings.SplitSeq(text, "\n") {
		if stripped := withoutNumbering(strings.TrimSpace(line)); stripped != "" {
			lines = append(lines, stripped)
		}
	}
	return lines
}

func withoutNumbering(line string) string {
	if parts := numberedLine.FindStringSubmatch(line); parts != nil {
		return cmp.Or(parts[1], parts[2])
	}
	return line
}

func diffTextLines(before, after []string) *TextLinesDiff {
	removed, added := linesMissingFrom(after, before), linesMissingFrom(before, after)
	diff := &TextLinesDiff{Added: []string{}, Removed: []string{}, Changed: []TextLineChange{}}
	rewordedFrom := matchAlikeLines(removed, added)
	used := make([]bool, len(removed))
	for i, line := range added {
		from, reworded := rewordedFrom[i]
		if !reworded {
			diff.Added = append(diff.Added, line)
			continue
		}
		used[from] = true
		diff.Changed = append(diff.Changed, TextLineChange{Before: removed[from], After: line})
	}
	for i, line := range removed {
		if !used[i] {
			diff.Removed = append(diff.Removed, line)
		}
	}
	return diff
}

func linesMissingFrom(others, lines []string) []string {
	counts := map[string]int{}
	for _, line := range others {
		counts[foldLine(line)]++
	}
	missing := []string{}
	for _, line := range lines {
		if key := foldLine(line); counts[key] > 0 {
			counts[key]--
			continue
		}
		missing = append(missing, line)
	}
	return missing
}

func matchAlikeLines(removed, added []string) map[int]int {
	type pair struct {
		from, to int
		alike    float64
	}
	pairs := []pair{}
	for to, after := range added {
		for from, before := range removed {
			if alike := wordingAlike(before, after); alike >= alikeRatio {
				pairs = append(pairs, pair{from, to, alike})
			}
		}
	}
	slices.SortStableFunc(pairs, func(a, b pair) int { return cmp.Compare(b.alike, a.alike) })
	matches, used := map[int]int{}, map[int]bool{}
	for _, candidate := range pairs {
		if _, done := matches[candidate.to]; done || used[candidate.from] {
			continue
		}
		matches[candidate.to], used[candidate.from] = candidate.from, true
	}
	return matches
}

func wordingAlike(a, b string) float64 {
	a, b = foldLine(withoutLeftOutEnding(a)), foldLine(withoutLeftOutEnding(b))
	inA, inB := runePairs(a), runePairs(b)
	shared := 0
	for pair, count := range inA {
		shared += min(count, inB[pair])
	}
	total := len([]rune(a)) + len([]rune(b)) - 2
	alike := 0.0
	if total > 0 {
		alike = 2 * float64(shared) / float64(total)
	}
	if strings.Contains(a, b) || strings.Contains(b, a) {
		return max(alike, alikeRatio)
	}
	return alike
}

func runePairs(text string) map[[2]rune]int {
	runes := []rune(text)
	pairs := map[[2]rune]int{}
	for i := 1; i < len(runes); i++ {
		pairs[[2]rune{runes[i-1], runes[i]}]++
	}
	return pairs
}

func markMovedFromTerms(terms, exclusions *TextLinesDiff, termsBefore []string) {
	excludedBefore := slices.DeleteFunc(slices.Clone(termsBefore), func(line string) bool { return !excludingLine.MatchString(line) })
	exclusions.Added = slices.DeleteFunc(exclusions.Added, func(text string) bool {
		moved := slices.ContainsFunc(excludedBefore, func(line string) bool { return strings.Contains(foldLine(line), foldLine(text)) })
		if moved {
			exclusions.Moved = append(exclusions.Moved, text)
		}
		return moved
	})
	terms.Removed = slices.DeleteFunc(terms.Removed, func(line string) bool {
		rest := foldLine(line)
		for _, text := range exclusions.Moved {
			rest = strings.Replace(rest, foldLine(text), "", 1)
		}
		return rest != foldLine(line) && exclusionGlue.MatchString(rest)
	})
}
