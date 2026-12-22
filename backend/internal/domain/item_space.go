package domain

import (
	"slices"
	"strings"
)

var wholeHomeSpaces = []string{"全室", "全屋", "未分", "全室／未分", "全室/未分"}

func ItemSpace(space string) string {
	space = strings.Join(strings.Fields(space), " ")
	if slices.Contains(wholeHomeSpaces, space) {
		return ""
	}
	return space
}
