package store

import (
	"strings"
	"testing"
)

func TestSearchSynonymWordsBelongToOneGroup(t *testing.T) {
	owner := map[string]int{}
	for i, group := range searchSynonymGroups {
		if len(group) < 2 {
			t.Errorf("group %d has no synonyms: %v", i, group)
		}
		for _, word := range group {
			key := strings.ToLower(word)
			if previous, seen := owner[key]; seen {
				t.Errorf("%s is in groups %d and %d", word, previous, i)
			}
			owner[key] = i
		}
	}
}
