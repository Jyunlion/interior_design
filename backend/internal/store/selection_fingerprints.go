package store

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"slices"
	"strings"
)

func draftFingerprints(selections []Selection) map[selectionPlace]string {
	drafts := map[selectionPlace][]Selection{}
	for _, selection := range selections {
		if selection.Status == SelectionDraft {
			drafts[selection.place()] = append(drafts[selection.place()], selection)
		}
	}
	fingerprints := map[selectionPlace]string{}
	for place, options := range drafts {
		slices.SortFunc(options, func(a, b Selection) int { return cmp.Compare(a.ID, b.ID) })
		var content strings.Builder
		_, _ = fmt.Fprintf(&content, "%q %q", place.location, place.item)
		for _, option := range options {
			price := "unstated"
			if option.PriceDelta != nil {
				price = fmt.Sprint(*option.PriceDelta)
			}
			_, _ = fmt.Fprintf(&content, "\n%d %q %q %s %v", option.ID, option.Spec, option.Note, price, slices.Sorted(slices.Values(option.PhotoIDs)))
		}
		fingerprints[place] = textFingerprint(content.String())
	}
	return fingerprints
}

func textFingerprint(content string) string {
	sum := sha256.Sum256([]byte(content))
	return hex.EncodeToString(sum[:16])
}
