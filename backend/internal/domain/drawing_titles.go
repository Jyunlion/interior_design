package domain

import (
	"regexp"
	"slices"
	"strings"
)

type DrawingSheetKind string

const (
	SheetDemolition DrawingSheetKind = "demolition"
	SheetPartition  DrawingSheetKind = "partition"
	SheetOutlets    DrawingSheetKind = "outlets"
	SheetAirCon     DrawingSheetKind = "aircon"
	SheetLights     DrawingSheetKind = "lights"
	SheetTiles      DrawingSheetKind = "tiles"
	SheetWoodwork   DrawingSheetKind = "woodwork"
	SheetCabinets   DrawingSheetKind = "cabinets"
	SheetKitchen    DrawingSheetKind = "kitchen"
	SheetPaint      DrawingSheetKind = "paint"
)

type sheetTitle struct {
	kind  DrawingSheetKind
	words *regexp.Regexp
}

var (
	sheetTitles = []sheetTitle{
		{SheetDemolition, regexp.MustCompile(`拆除|打除|拆牆`)},
		{SheetPartition, regexp.MustCompile(`隔間|放樣|砌磚|砌牆|新砌`)},
		{SheetOutlets, regexp.MustCompile(`水電|插座|開關|迴路|弱電|強電|配電|電氣|給水|給排水|排水|配管|管線`)},
		{SheetAirCon, regexp.MustCompile(`空調|冷氣`)},
		{SheetLights, regexp.MustCompile(`天花|燈|照明|輕鋼架`)},
		{SheetTiles, regexp.MustCompile(`^磚|[^砌]磚|地坪|鋪面|石材|地面|(浴室|衛浴|浴廁|廁所)(立面|展開|圖)`)},
		{SheetCabinets, regexp.MustCompile(`系統(櫃|板|家|傢)`)},
		{SheetKitchen, regexp.MustCompile(`廚具|檯面|流理|廚房(立面|櫃|圖|平面)`)},
		{SheetPaint, regexp.MustCompile(`油漆|色號|塗料|配色|色彩|漆色`)},
	}
	pictureTitle   = regexp.MustCompile(`(?i)3d|透視|模擬|渲染|效果圖|示意圖`)
	elevationTitle = regexp.MustCompile(`立面|剖面|大樣|展開|詳圖|櫃`)
	wholeSetTitle  = regexp.MustCompile(`全套|整套|圖冊|圖集|施工圖`)
	elevationKinds = []DrawingSheetKind{SheetWoodwork, SheetCabinets, SheetKitchen}
)

type SheetDrawing struct {
	GroupID int64
	Title   string
	Trades  []string
}

func (drawing SheetDrawing) named() []DrawingSheetKind {
	kinds := []DrawingSheetKind{}
	for _, title := range sheetTitles {
		if title.words.MatchString(drawing.Title) {
			kinds = append(kinds, title.kind)
		}
	}
	return kinds
}

func (drawing SheetDrawing) tradesTold() []string {
	told := slices.Clone(drawing.Trades)
	for _, rule := range sheetRules {
		for _, word := range rule.drawnFor {
			if strings.Contains(drawing.Title, word) {
				told = append(told, word)
			}
		}
	}
	return told
}

func drawnForAny(trades []string) []DrawingSheetKind {
	kinds := []DrawingSheetKind{}
	for _, rule := range sheetRules {
		if slices.ContainsFunc(trades, func(trade string) bool { return tradeHas(trade, rule.drawnFor) }) {
			kinds = append(kinds, rule.kind)
		}
	}
	return kinds
}

func (drawing SheetDrawing) Sheets() []DrawingSheetKind {
	if pictureTitle.MatchString(drawing.Title) {
		return []DrawingSheetKind{}
	}
	if named := drawing.named(); len(named) > 0 {
		return named
	}
	told := drawnForAny(drawing.tradesTold())
	if elevationTitle.MatchString(drawing.Title) {
		shown := slices.DeleteFunc(slices.Clone(elevationKinds), func(kind DrawingSheetKind) bool { return !slices.Contains(told, kind) })
		if len(shown) > 0 {
			return shown
		}
		if len(told) == 0 {
			return []DrawingSheetKind{SheetWoodwork, SheetCabinets}
		}
	}
	if len(told) == 0 && wholeSetTitle.MatchString(drawing.Title) {
		return DrawingSheetKinds()
	}
	return told
}
