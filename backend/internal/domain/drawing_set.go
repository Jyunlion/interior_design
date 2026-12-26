package domain

import (
	"cmp"
	"regexp"
	"slices"
)

type partOfTrade struct {
	trades  []string
	work    *regexp.Regexp
	assumed bool
}

type sheetRule struct {
	kind     DrawingSheetKind
	name     string
	drawnFor []string
	also     []partOfTrade
}

var sheetRules = []sheetRule{
	{kind: SheetDemolition, name: "拆除圖", drawnFor: []string{"拆除"}},
	{kind: SheetPartition, name: "隔間放樣圖", drawnFor: []string{"隔間"}, also: []partOfTrade{
		{trades: []string{"泥作", "木作"}, work: regexp.MustCompile(`隔間|砌磚|砌牆|新砌|放樣|封牆`)}}},
	{kind: SheetOutlets, name: "水電開關插座圖", drawnFor: []string{"水電", "弱電", "配電"}},
	{kind: SheetAirCon, name: "空調配置圖", drawnFor: []string{"空調", "冷氣"}},
	{kind: SheetLights, name: "天花燈具圖", drawnFor: []string{"燈", "天花", "輕鋼架"}, also: []partOfTrade{
		{trades: []string{"水電"}, work: regexp.MustCompile(`燈|照明`), assumed: true},
		{trades: []string{"木作"}, work: regexp.MustCompile(`天花|燈`), assumed: true}}},
	{kind: SheetTiles, name: "地坪磁磚計畫圖", drawnFor: []string{"磁磚", "貼磚", "地磚", "石材"}, also: []partOfTrade{
		{trades: []string{"泥作"}, work: regexp.MustCompile(`[^砌打紅]磚|^磚|地坪|鋪面|石材|大理石`), assumed: true}}},
	{kind: SheetWoodwork, name: "木作立面圖", drawnFor: []string{"木作"}, also: []partOfTrade{
		{trades: []string{"木作"}, work: regexp.MustCompile(`櫃|牆|門|床|桌|架|造型|線板|壁板|玄關|臥榻|隔屏|格柵|立面`), assumed: true}}},
	{kind: SheetCabinets, name: "系統櫃立面圖", drawnFor: []string{"系統"}},
	{kind: SheetKitchen, name: "廚具圖", drawnFor: []string{"廚具"}},
	{kind: SheetPaint, name: "油漆色號", drawnFor: []string{"油漆", "塗裝", "塗料"}},
}

func DrawingSheetKinds() []DrawingSheetKind {
	kinds := make([]DrawingSheetKind, len(sheetRules))
	for i, rule := range sheetRules {
		kinds[i] = rule.kind
	}
	return kinds
}

type SheetState string

const (
	SheetMissing SheetState = "missing"
	SheetReady   SheetState = "ready"
	SheetListed  SheetState = "listed"
	SheetSkipped SheetState = "skipped"
)

type QuotedWork struct {
	Trade string
	Name  string
}

type SheetVisit struct {
	ID       int64
	Trade    string
	StartsOn string
	Done     bool
}

type SheetNeed struct {
	AssignmentID int64  `json:"assignmentId"`
	Trade        string `json:"trade"`
	StartsOn     string `json:"startsOn"`
}

type DrawingSetFacts struct {
	Quoted   []QuotedWork
	Visits   []SheetVisit
	Drawings []SheetDrawing
	Picked   map[int64][]DrawingSheetKind
	Skipped  []DrawingSheetKind
	Listed   map[DrawingSheetKind]int
}

type DrawingSheet struct {
	Kind     DrawingSheetKind
	Name     string
	State    SheetState
	Trades   []string
	Need     *SheetNeed
	Drawings []int64
	Listed   int
}

func (facts DrawingSetFacts) SheetsOf(drawing SheetDrawing) []DrawingSheetKind {
	if picked, decided := facts.Picked[drawing.GroupID]; decided {
		return picked
	}
	return drawing.Sheets()
}

func (facts DrawingSetFacts) worksQuoted(trade string) []string {
	works := []string{}
	for _, quoted := range facts.Quoted {
		if quoted.Name != "" && !SameTrade(quoted.Name, trade) && slices.ContainsFunc(SplitTrades(quoted.Trade), func(part string) bool { return SameTrade(part, trade) }) {
			works = append(works, quoted.Name)
		}
	}
	return works
}

func (rule sheetRule) neededBy(trade string, works []string) bool {
	for _, part := range rule.also {
		if tradeHas(trade, part.trades) {
			return (len(works) == 0 && part.assumed) || slices.ContainsFunc(works, part.work.MatchString)
		}
	}
	return tradeHas(trade, rule.drawnFor)
}

type sheetTrade struct {
	name  string
	works []string
	need  *SheetNeed
	done  bool
}

func (facts DrawingSetFacts) trades() []sheetTrade {
	trades := []sheetTrade{}
	find := func(name string) *sheetTrade {
		index := slices.IndexFunc(trades, func(known sheetTrade) bool { return SameTrade(known.name, name) })
		if index < 0 {
			trades = append(trades, sheetTrade{name: name, works: facts.worksQuoted(name)})
			index = len(trades) - 1
		}
		return &trades[index]
	}
	visits := slices.SortedStableFunc(slices.Values(facts.Visits), func(a, b SheetVisit) int { return cmp.Compare(a.StartsOn, b.StartsOn) })
	for _, visit := range visits {
		for _, part := range SplitTrades(visit.Trade) {
			trade := find(part)
			if visit.Done {
				trade.done = true
			} else if trade.need == nil {
				trade.need = &SheetNeed{AssignmentID: visit.ID, Trade: visit.Trade, StartsOn: visit.StartsOn}
			}
		}
	}
	for _, quoted := range facts.Quoted {
		for _, part := range SplitTrades(quoted.Trade) {
			if TradeNeedsCrew(part) {
				find(part)
			}
		}
	}
	return slices.DeleteFunc(trades, func(trade sheetTrade) bool { return trade.done && trade.need == nil })
}

func DrawingSet(facts DrawingSetFacts) []DrawingSheet {
	drawn := map[DrawingSheetKind][]int64{}
	for _, drawing := range facts.Drawings {
		for _, kind := range facts.SheetsOf(drawing) {
			drawn[kind] = append(drawn[kind], drawing.GroupID)
		}
	}
	trades := facts.trades()
	sheets := []DrawingSheet{}
	for _, rule := range sheetRules {
		sheet := DrawingSheet{Kind: rule.kind, Name: rule.name, Drawings: drawn[rule.kind], Listed: facts.Listed[rule.kind]}
		for _, trade := range trades {
			if !rule.neededBy(trade.name, trade.works) {
				continue
			}
			sheet.Trades = append(sheet.Trades, trade.name)
			if trade.need != nil && (sheet.Need == nil || trade.need.StartsOn < sheet.Need.StartsOn) {
				sheet.Need = trade.need
			}
		}
		if len(sheet.Trades) > 0 {
			sheet.State = sheet.stateWhen(slices.Contains(facts.Skipped, rule.kind))
			sheets = append(sheets, sheet)
		}
	}
	slices.SortStableFunc(sheets, func(a, b DrawingSheet) int { return cmp.Compare(a.neededOn(), b.neededOn()) })
	return sheets
}

func (sheet DrawingSheet) stateWhen(skipped bool) SheetState {
	switch {
	case len(sheet.Drawings) > 0:
		return SheetReady
	case skipped:
		return SheetSkipped
	case sheet.Listed > 0:
		return SheetListed
	default:
		return SheetMissing
	}
}

func (sheet DrawingSheet) neededOn() string {
	if sheet.Need == nil {
		return "9999-12-31"
	}
	return sheet.Need.StartsOn
}
