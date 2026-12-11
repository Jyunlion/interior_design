package store

import (
	"strings"
	"testing"
)

func TestCareGuidesForTradesMatchesKeywordsInCaseTrades(t *testing.T) {
	guides := []CareGuide{
		{Trade: "防水/浴室", Tips: []string{"a"}},
		{Trade: "水電", Tips: []string{"b"}},
		{Trade: "泥作、磁磚", Tips: []string{"c"}},
		{Trade: "鋁窗", Tips: []string{"d"}},
	}
	matched := CareGuidesForTrades(guides, []string{" ", "浴室", "水電工程", "廚房磁磚", "水"})
	trades := []string{}
	for _, guide := range matched {
		trades = append(trades, guide.Trade)
	}
	if strings.Join(trades, ",") != "防水/浴室,水電,泥作、磁磚" {
		t.Fatalf("matched: %v", trades)
	}
	if got := CareGuidesForTrades(guides, nil); len(got) != 0 || got == nil {
		t.Fatalf("no trades: %#v", got)
	}
}

func TestDefaultCareGuidesAreValidAndShort(t *testing.T) {
	normalized, err := normalizeCareGuides(DefaultCareGuides)
	if err != nil {
		t.Fatal(err)
	}
	for _, guide := range normalized {
		if len(guide.Tips) > 5 {
			t.Fatalf("%s has %d tips", guide.Trade, len(guide.Tips))
		}
	}
}
