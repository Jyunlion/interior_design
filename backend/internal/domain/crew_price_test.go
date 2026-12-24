package domain

import (
	"reflect"
	"testing"
)

func pricedLine(id int, unitPrice, quantity int64, unit string) CrewLinePrice {
	return CrewLinePrice{LineID: id, UnitPrice: unitPrice, PricedQuantityMilli: quantity, PricedUnit: unit}
}

func TestCrewPriceResult(t *testing.T) {
	lines := []CrewPriceLine{
		{ID: 1, Name: "防水", Unit: "坪", QuantityMilli: 12_500},
		{ID: 2, Name: "貼磚", Unit: "坪", QuantityMilli: 3_333},
		{ID: 3, Name: "門檻", Unit: "式", QuantityMilli: 1_000},
	}
	oldMaterial := func(line CrewLinePrice) CrewLinePrice {
		line.PricedMaterial = "地磚：舊款"
		return line
	}
	states := func(result CrewPriceResult) []CrewPriceState {
		found := []CrewPriceState{}
		for _, line := range result.Lines {
			found = append(found, line.State)
		}
		return found
	}
	cases := map[string]struct {
		answer   CrewPriceAnswer
		total    int64
		unpriced int
		outdated bool
		states   []CrewPriceState
	}{
		"every line priced, rounded like the quote": {
			answer: CrewPriceAnswer{Mode: CrewPricePerUnit, Lines: []CrewLinePrice{pricedLine(1, 1801, 12_500, "坪"), pricedLine(2, 4500, 3_333, "坪"), pricedLine(3, 900, 1_000, "式")}},
			total:  22_513 + 14_999 + 900, states: []CrewPriceState{CrewLinePriced, CrewLinePriced, CrewLinePriced},
		},
		"a blank and a declined line leave the total incomplete": {
			answer: CrewPriceAnswer{Mode: CrewPricePerUnit, Lines: []CrewLinePrice{pricedLine(1, 1800, 12_500, "坪"), {LineID: 3, Declined: true, PricedUnit: "式", PricedQuantityMilli: 1_000}}},
			total:  22_500, unpriced: 2, states: []CrewPriceState{CrewLinePriced, CrewLineMissing, CrewLineDeclined},
		},
		"a unit price follows a new quantity but not a new unit": {
			answer: CrewPriceAnswer{Mode: CrewPricePerUnit, Lines: []CrewLinePrice{pricedLine(1, 1000, 10_000, "坪"), pricedLine(2, 1000, 3_333, "式"), pricedLine(3, 900, 1_000, "式")}},
			total:  13_400, unpriced: 1, states: []CrewPriceState{CrewLinePriced, CrewLineUnitChanged, CrewLinePriced},
		},
		"a lump sum for old quantities is outdated": {
			answer: CrewPriceAnswer{Mode: CrewPriceLumpSum, LumpSum: 60_000, Lines: []CrewLinePrice{pricedLine(1, 0, 10_000, "坪"), pricedLine(2, 0, 3_333, "坪"), {LineID: 3, Declined: true, PricedUnit: "式", PricedQuantityMilli: 1_000}}},
			total:  60_000, unpriced: 1, outdated: true, states: []CrewPriceState{CrewLineInLumpSum, CrewLineInLumpSum, CrewLineDeclined},
		},
		"a unit price for an old material still adds up but is outdated": {
			answer: CrewPriceAnswer{Mode: CrewPricePerUnit, Lines: []CrewLinePrice{oldMaterial(pricedLine(1, 1000, 12_500, "坪")), pricedLine(2, 1000, 3_333, "坪"), pricedLine(3, 900, 1_000, "式")}},
			total:  16_733, outdated: true, states: []CrewPriceState{CrewLinePriced, CrewLinePriced, CrewLinePriced},
		},
		"a lump sum for an old material is outdated": {
			answer: CrewPriceAnswer{Mode: CrewPriceLumpSum, LumpSum: 60_000, Lines: []CrewLinePrice{oldMaterial(pricedLine(1, 0, 12_500, "坪")), pricedLine(2, 0, 3_333, "坪"), pricedLine(3, 0, 1_000, "式")}},
			total:  60_000, outdated: true, states: []CrewPriceState{CrewLineInLumpSum, CrewLineInLumpSum, CrewLineInLumpSum},
		},
		"an old material on a declined line does not matter": {
			answer: CrewPriceAnswer{Mode: CrewPriceLumpSum, LumpSum: 60_000, Lines: []CrewLinePrice{{LineID: 1, Declined: true, PricedMaterial: "地磚：舊款", PricedUnit: "坪", PricedQuantityMilli: 12_500}, pricedLine(2, 0, 3_333, "坪"), pricedLine(3, 0, 1_000, "式")}},
			total:  60_000, unpriced: 1, states: []CrewPriceState{CrewLineDeclined, CrewLineInLumpSum, CrewLineInLumpSum},
		},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			result := tc.answer.PriceLines(lines)
			if result.Total != tc.total || result.Unpriced != tc.unpriced || result.Outdated != tc.outdated || !reflect.DeepEqual(states(result), tc.states) {
				t.Fatalf("got %+v", result)
			}
		})
	}
}

func TestPricingLocationKeepsOnlyDistrictAndFloor(t *testing.T) {
	for address, want := range map[string]string{
		"台北市信義區松仁路100號5樓":         "台北市信義區・5樓",
		"110 台北市信義區松仁路 100 號 12F": "台北市信義區・12樓",
		"新竹縣竹北市光明六路10號":           "新竹縣竹北市",
		"高雄市前鎮區中山二路2號地下1樓":        "高雄市前鎮區・地下1樓",
		"嘉義市東區民族路1號三樓之2":          "嘉義市東區・三樓",
		"板橋區文化路一段1號":              "板橋區",
		"松仁路100號":                 "",
		"":                        "",
	} {
		if got := PricingLocation(address); got != want {
			t.Errorf("PricingLocation(%q) = %q, want %q", address, got, want)
		}
	}
}

func TestRevealsHome(t *testing.T) {
	const address, client, phone = "台北市信義區松仁路100號5樓", "陳小姐", "0912-345-678"
	for text, want := range map[string]bool{
		"台北市信義區・5樓・有電梯": false,
		"信義區松仁路 100 號":  true,
		"陳小姐家":          true,
		"問 0912 345678": true,
		"磁磚由我們叫料，下週開工":  false,
	} {
		if got := RevealsHome(text, address, client, phone); got != want {
			t.Errorf("RevealsHome(%q) = %v, want %v", text, got, want)
		}
	}
	if RevealsHome("台北市信義區", "台北市信義區", "", "") || RevealsHome("任何文字", "", "", "") {
		t.Error("a district alone and empty details must not count as revealing")
	}
}
