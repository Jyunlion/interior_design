package domain

import (
	"reflect"
	"testing"
)

func TestLaterOutcomes(t *testing.T) {
	t.Parallel()
	line := func(trade, name, space string) LineItem { return LineItem{Trade: trade, Name: name, Space: space} }
	wardrobe, shelf := line("木作", "衣櫃", "主臥"), line("木作", "書架", "")
	later := func(batch string, left int, item LineItem) LaterItem {
		return LaterItem{Batch: batch, Left: left, Item: item}
	}
	for name, test := range map[string]struct {
		items       []LaterItem
		quote, uses []LineItem
		want        []LaterOutcome
	}{
		"waits when it left the quote": {
			items: []LaterItem{later("a", 0, wardrobe)}, quote: []LineItem{shelf},
			want: []LaterOutcome{{}},
		},
		"is back when the old version returns, whatever the spacing or trade suffix": {
			items: []LaterItem{later("a", 0, wardrobe)}, quote: []LineItem{line("木作工程", " 衣櫃 ", "主臥")},
			want: []LaterOutcome{{State: LaterBackInQuote}},
		},
		"another space is another item": {
			items: []LaterItem{later("a", 0, wardrobe)}, quote: []LineItem{line("木作", "衣櫃", "次臥")},
			want: []LaterOutcome{{}},
		},
		"the same line that stayed does not hide the postponed one": {
			items: []LaterItem{later("a", 1, wardrobe)}, quote: []LineItem{wardrobe},
			want: []LaterOutcome{{}},
		},
		"two of the same postponed one after the other": {
			items: []LaterItem{later("a", 1, wardrobe), later("b", 0, wardrobe)}, quote: []LineItem{wardrobe},
			want: []LaterOutcome{{}, {State: LaterBackInQuote}},
		},
		"two of the same postponed together, one is back": {
			items: []LaterItem{later("a", 0, wardrobe), later("a", 0, wardrobe)}, quote: []LineItem{wardrobe},
			want: []LaterOutcome{{State: LaterBackInQuote}, {}},
		},
		"each use takes one": {
			items: []LaterItem{later("a", 0, wardrobe), later("a", 0, wardrobe), later("a", 0, shelf)}, uses: []LineItem{shelf, wardrobe},
			want: []LaterOutcome{{State: LaterUsed, Use: 1}, {}, {State: LaterUsed, Use: 0}},
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			if got := LaterOutcomes(test.items, test.quote, test.uses); !reflect.DeepEqual(got, test.want) {
				t.Errorf("outcomes = %+v, want %+v", got, test.want)
			}
		})
	}
}
