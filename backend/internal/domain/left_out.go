package domain

import (
	"regexp"
	"slices"
	"strings"
)

type LeftOutHow string

const (
	LeftOutLater LeftOutHow = "later"
	LeftOutDrop  LeftOutHow = "drop"
)

type LeftOutItem struct {
	Trade   string     `json:"trade"`
	Name    string     `json:"name"`
	Space   string     `json:"space"`
	How     LeftOutHow `json:"how"`
	Left    int        `json:"left"`
	Line    string     `json:"line"`
	Pending bool       `json:"pending"`
}

var leftOutEnding = regexp.MustCompile(`（(?:之後再做|這次不做)）$`)

func SettleLeftOut(items []LeftOutItem, exclusions []string, quoted []LineItem) []LeftOutItem {
	written := foldedLines(exclusions)
	counts := map[laterName]int{}
	for _, item := range quoted {
		if item.QuantityMilli > 0 {
			counts[leftOutNameOf(item.Name, item.Space)]++
		}
	}
	settled := []LeftOutItem{}
	for _, item := range items {
		if !written[foldLine(item.Line)] {
			item.Line, item.Pending = "", false
		}
		if item.Line == "" && counts[leftOutNameOf(item.Name, item.Space)] > item.Left {
			continue
		}
		settled = append(settled, item)
	}
	return settled
}

func ExclusionsWithoutLeftOut(exclusions []string, items []LeftOutItem) []string {
	lines := make([]string, len(items))
	for i, item := range items {
		lines[i] = item.Line
	}
	own := foldedLines(lines)
	return slices.DeleteFunc(slices.Clone(exclusions), func(line string) bool { return own[foldLine(line)] })
}

func postponedBy(items []LeftOutItem) func(LineItem) bool {
	written := map[laterName][]LeftOutHow{}
	for _, item := range items {
		if item.Line != "" {
			name := leftOutNameOf(item.Name, item.Space)
			written[name] = append(written[name], item.How)
		}
	}
	return func(item LineItem) bool {
		name := leftOutNameOf(item.Name, item.Space)
		hows := written[name]
		if len(hows) > 1 {
			written[name] = hows[1:]
		}
		return len(hows) > 0 && hows[0] == LeftOutLater
	}
}

func leftOutNameOf(name, space string) laterName {
	return laterName{name: strings.Join(strings.Fields(name), " "), space: ItemSpace(space)}
}

func foldedLines(lines []string) map[string]bool {
	folded := map[string]bool{}
	for _, line := range lines {
		if key := foldLine(line); key != "" {
			folded[key] = true
		}
	}
	return folded
}

func withoutLeftOutEnding(line string) string {
	return leftOutEnding.ReplaceAllString(line, "")
}
