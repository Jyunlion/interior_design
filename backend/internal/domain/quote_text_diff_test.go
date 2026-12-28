package domain

import (
	"reflect"
	"testing"
)

func TestDiffWordingComparesLineByLine(t *testing.T) {
	previous := QuoteSide{
		Terms:      "1. 報價有效期限 30 天。\n2. 付款依合約分期辦理。\n3. 完工後保固一年。",
		Exclusions: []string{"燈具", "窗簾", "冷氣設備"},
	}
	current := QuoteSide{
		Terms:      "1. 報價有效期限 14 天。\n\n2. 完工後保固一年。\n3. 材料如遇缺貨可用同級品替代。",
		Exclusions: []string{"窗簾", "冷氣設備與配管", "家電"},
	}
	terms, exclusions := diffWording(previous, current)
	wantTerms := &TextLinesDiff{
		Added:   []string{"材料如遇缺貨可用同級品替代。"},
		Removed: []string{"付款依合約分期辦理。"},
		Changed: []TextLineChange{{Before: "報價有效期限 30 天。", After: "報價有效期限 14 天。"}},
	}
	if !reflect.DeepEqual(terms, wantTerms) {
		t.Errorf("terms = %+v", terms)
	}
	wantExclusions := &TextLinesDiff{
		Added:   []string{"家電"},
		Removed: []string{"燈具"},
		Changed: []TextLineChange{{Before: "冷氣設備", After: "冷氣設備與配管"}},
	}
	if !reflect.DeepEqual(exclusions, wantExclusions) {
		t.Errorf("exclusions = %+v", exclusions)
	}
}

func TestDiffWordingKeepsQuietAboutOrderAndNumbers(t *testing.T) {
	previous := QuoteSide{Terms: "1. 甲方提供電力。\n2. 1.5 倍計價。", Exclusions: []string{"燈具", "窗簾"}}
	current := QuoteSide{Terms: "（一） 1.5 倍計價。\n（二）甲方提供 電力。", Exclusions: []string{"窗簾", "燈具"}}
	if terms, exclusions := diffWording(previous, current); terms != nil || exclusions != nil {
		t.Errorf("terms = %+v, exclusions = %+v", terms, exclusions)
	}
	if diff := DiffQuotes(previous, current); !diff.TermsChanged {
		t.Error("the text did change")
	}
}

func TestExclusionsMovedOutOfTheTermsAreNotNew(t *testing.T) {
	previous := QuoteSide{Terms: "1. 報價有效期限 30 天。\n2. 不含冷氣設備、管委會保證金。\n3. 本報價不含：燈具"}
	current := QuoteSide{Terms: "1. 報價有效期限 30 天。", Exclusions: []string{"冷氣設備", "管委會保證金", "燈具", "窗簾"}}
	terms, exclusions := diffWording(previous, current)
	if terms != nil {
		t.Errorf("terms = %+v", terms)
	}
	want := &TextLinesDiff{Added: []string{"窗簾"}, Removed: []string{}, Changed: []TextLineChange{}, Moved: []string{"冷氣設備", "管委會保證金", "燈具"}}
	if !reflect.DeepEqual(exclusions, want) {
		t.Errorf("exclusions = %+v", exclusions)
	}

	current.Exclusions = []string{"冷氣設備"}
	if terms, _ := diffWording(previous, current); terms == nil || len(terms.Removed) != 2 {
		t.Errorf("a line only partly moved has to stay visible: %+v", terms)
	}
}

func TestLinesWithoutNumbering(t *testing.T) {
	for line, want := range map[string]string{
		"1. 報價": "報價", "２報價": "２報價", "12、報價": "報價", "- 報價": "報價", "三、報價": "報價", "(2)報價": "報價",
		"1.5 倍": "1.5 倍", "30 天內": "30 天內", "一次付清": "一次付清", "-5%": "-5%", "1. 5 天內": "5 天內",
	} {
		if got := withoutNumbering(line); got != want {
			t.Errorf("withoutNumbering(%q) = %q, want %q", line, got, want)
		}
	}
}

func TestPastExclusionsAreRankedByUse(t *testing.T) {
	got := PastExclusionsOf([]QuotedCase{{Exclusions: []string{"窗簾", " 燈 具 "}}, {Exclusions: []string{"燈具", "燈具", "家電"}}})
	want := []PastExclusion{{Text: "燈 具", Quotes: 2}, {Text: "窗簾", Quotes: 1}, {Text: "家電", Quotes: 1}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("past = %+v", got)
	}
}

func TestEveryDifferenceAddsUpToTheTotal(t *testing.T) {
	previous := QuoteSide{Discount: 1111, DesignCredit: 5000, TaxRate: 5, Items: []LineItem{
		diffLine("木作", "系統櫃", "尺", 12_340, 6789), diffLine("油漆", "木作噴漆", "式", 1000, 11_400), diffLine("水電", "插座", "個", 5000, 555),
	}}
	current := QuoteSide{Discount: 777, TaxRate: 5, Items: []LineItem{
		diffLine("木作", "系統櫃", "尺", 14_560, 6543), diffLine("水電", "插座", "個", 5000, 555), diffLine("空調", "冷氣配管", "尺", 33_300, 321),
	}}
	diff := DiffQuotes(previous, current)
	sum := diff.DiscountBefore - diff.DiscountAfter + diff.CreditBefore - diff.CreditAfter + diff.TaxAfter - diff.TaxBefore
	for _, item := range diff.Added {
		sum += item.Amount
	}
	for _, item := range diff.Removed {
		sum -= item.Amount
	}
	for _, change := range diff.Changed {
		sum += change.After.Amount - change.Before.Amount
	}
	if sum != diff.TotalDelta || sum == 0 {
		t.Errorf("rows add up to %d, total differs by %d", sum, diff.TotalDelta)
	}
}

func TestLeftOutItemsAreComparedByNameNotByEnding(t *testing.T) {
	previous := QuoteSide{Exclusions: []string{"主臥衣櫃（之後再做）", "書架（之後再做）"}}
	current := QuoteSide{Exclusions: []string{"電視牆（之後再做）", "書架（這次不做）"}}
	_, exclusions := diffWording(previous, current)
	want := &TextLinesDiff{Added: []string{"電視牆（之後再做）"}, Removed: []string{"主臥衣櫃（之後再做）"}, Changed: []TextLineChange{{Before: "書架（之後再做）", After: "書架（這次不做）"}}}
	if !reflect.DeepEqual(exclusions, want) {
		t.Errorf("exclusions = %+v", exclusions)
	}
}
