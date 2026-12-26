package domain

import (
	"slices"
	"testing"
)

func TestDrawingTitlesSayWhichSheetTheyAre(t *testing.T) {
	t.Parallel()
	for _, tt := range []struct {
		title  string
		trades []string
		want   []DrawingSheetKind
	}{
		{"01_拆除圖 v2", nil, []DrawingSheetKind{SheetDemolition}},
		{"隔間放樣圖", nil, []DrawingSheetKind{SheetPartition}},
		{"新砌磚牆尺寸", nil, []DrawingSheetKind{SheetPartition}},
		{"水電配置圖", nil, []DrawingSheetKind{SheetOutlets}},
		{"插座、開關與燈具圖", nil, []DrawingSheetKind{SheetOutlets, SheetLights}},
		{"木作天花圖", nil, []DrawingSheetKind{SheetLights}},
		{"浴室壁磚計畫", nil, []DrawingSheetKind{SheetTiles}},
		{"浴室立面圖", nil, []DrawingSheetKind{SheetTiles}},
		{"電視牆立面圖", nil, []DrawingSheetKind{SheetWoodwork, SheetCabinets}},
		{"電視牆立面圖", []string{"系統櫃"}, []DrawingSheetKind{SheetCabinets}},
		{"木作立面圖", nil, []DrawingSheetKind{SheetWoodwork}},
		{"系統櫃立面圖", nil, []DrawingSheetKind{SheetCabinets}},
		{"廚房立面圖", nil, []DrawingSheetKind{SheetKitchen}},
		{"廚房插座圖", nil, []DrawingSheetKind{SheetOutlets}},
		{"乳膠漆色號", nil, []DrawingSheetKind{SheetPaint}},
		{"IMG_0412", []string{"水電工程"}, []DrawingSheetKind{SheetOutlets}},
		{"IMG_0412", nil, nil},
		{"平面配置圖", nil, nil},
		{"客廳木作櫃 3D", nil, nil},
		{"施工圖 全套", nil, DrawingSheetKinds()},
		{"木作施工圖", nil, []DrawingSheetKind{SheetWoodwork}},
	} {
		if got := (SheetDrawing{Title: tt.title, Trades: tt.trades}).Sheets(); !slices.Equal(got, tt.want) {
			t.Errorf("%s %v = %v, want %v", tt.title, tt.trades, got, tt.want)
		}
	}
}

func TestEverySheetNameIsRecognisedAsItself(t *testing.T) {
	t.Parallel()
	for _, rule := range sheetRules {
		if got := (SheetDrawing{Title: rule.name}).Sheets(); !slices.Contains(got, rule.kind) {
			t.Errorf("%s = %v", rule.name, got)
		}
	}
}

func kindsIn(sheets []DrawingSheet, state SheetState) []DrawingSheetKind {
	kinds := []DrawingSheetKind{}
	for _, sheet := range sheets {
		if sheet.State == state {
			kinds = append(kinds, sheet.Kind)
		}
	}
	return kinds
}

func TestDrawingSetAsksOnlyForWorkTheQuoteNames(t *testing.T) {
	t.Parallel()
	for name, tt := range map[string]struct {
		quoted []QuotedWork
		visits []SheetVisit
		want   []DrawingSheetKind
	}{
		"nothing to go by":                  {want: []DrawingSheetKind{}},
		"waterproofing only":                {quoted: []QuotedWork{{"泥作", "浴室防水"}}, want: []DrawingSheetKind{}},
		"walls and tiles":                   {quoted: []QuotedWork{{"泥作", "新砌磚牆"}, {"泥作", "浴室壁磚"}}, want: []DrawingSheetKind{SheetPartition, SheetTiles}},
		"a ceiling without cabinets":        {quoted: []QuotedWork{{"木作工程", "平釘天花板"}}, want: []DrawingSheetKind{SheetLights}},
		"only on the schedule":              {visits: []SheetVisit{{ID: 1, Trade: "泥作", StartsOn: "2026-12-28"}}, want: []DrawingSheetKind{SheetTiles}},
		"a quote line that names no work":   {quoted: []QuotedWork{{"木作", "木作工程"}}, want: []DrawingSheetKind{SheetLights, SheetWoodwork}},
		"wiring without lights":             {quoted: []QuotedWork{{"水電", "全室配線更新"}}, want: []DrawingSheetKind{SheetOutlets}},
		"supervision needs no drawing":      {quoted: []QuotedWork{{"設計監工", "系統整合"}}, want: []DrawingSheetKind{}},
		"a crew that finished":              {quoted: []QuotedWork{{"拆除", "全室拆除"}}, visits: []SheetVisit{{ID: 1, Trade: "拆除", StartsOn: "2026-12-01", Done: true}}, want: []DrawingSheetKind{}},
		"a crew that has to come once more": {visits: []SheetVisit{{ID: 1, Trade: "拆除", StartsOn: "2026-12-01", Done: true}, {ID: 2, Trade: "拆除", StartsOn: "2027-01-01"}}, want: []DrawingSheetKind{SheetDemolition}},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			if got := kindsIn(DrawingSet(DrawingSetFacts{Quoted: tt.quoted, Visits: tt.visits}), SheetMissing); !slices.Equal(got, tt.want) {
				t.Fatalf("missing = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestDrawingSetPutsTheEarliestCrewFirstAndHearsTheDesigner(t *testing.T) {
	t.Parallel()
	facts := DrawingSetFacts{
		Quoted:   []QuotedWork{{"油漆", "全室油漆"}, {"系統櫃", "衣櫃"}},
		Visits:   []SheetVisit{{ID: 4, Trade: "木作", StartsOn: "2027-01-05"}, {ID: 3, Trade: "水電、空調", StartsOn: "2026-12-28"}, {ID: 5, Trade: "水電", StartsOn: "2027-02-01"}},
		Drawings: []SheetDrawing{{GroupID: 9, Title: "平面配置圖"}, {GroupID: 8, Title: "水電配置圖"}},
	}
	sheets := DrawingSet(facts)
	if got := kindsIn(sheets, SheetMissing); !slices.Equal(got, []DrawingSheetKind{SheetAirCon, SheetLights, SheetWoodwork, SheetCabinets, SheetPaint}) {
		t.Fatalf("missing = %v", got)
	}
	if need := sheets[0].Need; need == nil || need.AssignmentID != 3 || need.StartsOn != "2026-12-28" {
		t.Fatalf("need = %+v", need)
	}
	if last := sheets[len(sheets)-1]; last.Need != nil {
		t.Fatalf("paint is not on the schedule yet: %+v", last.Need)
	}

	facts.Skipped = []DrawingSheetKind{SheetAirCon, SheetOutlets}
	facts.Listed = map[DrawingSheetKind]int{SheetCabinets: 3, SheetOutlets: 12}
	facts.Picked = map[int64][]DrawingSheetKind{8: {}, 9: {SheetLights, SheetWoodwork}}
	sheets = DrawingSet(facts)
	for state, want := range map[SheetState][]DrawingSheetKind{
		SheetMissing: {SheetPaint}, SheetListed: {SheetCabinets}, SheetReady: {SheetLights, SheetWoodwork}, SheetSkipped: {SheetOutlets, SheetAirCon},
	} {
		if got := kindsIn(sheets, state); !slices.Equal(got, want) {
			t.Errorf("%s = %v, want %v", state, got, want)
		}
	}
}
