package domain

import (
	"cmp"
	"slices"
	"strings"
)

type LookbackState string

const (
	LookbackOver       LookbackState = "over"
	LookbackUnder      LookbackState = "under"
	LookbackEven       LookbackState = "even"
	LookbackUnquoted   LookbackState = "unquoted"
	LookbackUntraded   LookbackState = "untraded"
	LookbackIncomplete LookbackState = "incomplete"
	LookbackUnrecorded LookbackState = "unrecorded"
	LookbackUncosted   LookbackState = "uncosted"
)

var lookbackOrder = map[LookbackState]int{
	LookbackOver: 0, LookbackUnquoted: 0, LookbackUntraded: 0, LookbackEven: 1, LookbackUnder: 2, LookbackIncomplete: 3, LookbackUnrecorded: 4, LookbackUncosted: 5,
}

type LookbackReading string

const (
	LookbackReadable    LookbackReading = ""
	LookbackNothingYet  LookbackReading = "nothing"
	LookbackTooFew      LookbackReading = "few"
	LookbackNothingCost LookbackReading = "uncosted"
)

const (
	recordedEnoughPercent = 70
	spentEnoughPercent    = 50
	learnFromPercent      = 5
	learnUpToTimes        = 2
	roundCostFrom         = 1000
	roundCostTo           = 10
	lessonCases           = 3
	lessonMinCases        = 2
	lessonMinPercent      = 5
)

type LookbackTrade struct {
	Trade            string        `json:"trade"`
	State            LookbackState `json:"state"`
	SignedCost       int64         `json:"signedCost"`
	QuotedCost       int64         `json:"quotedCost"`
	QuotedPrice      int64         `json:"quotedPrice"`
	MissingCost      int           `json:"missingCost"`
	Spent            int64         `json:"spent"`
	Gap              int64         `json:"gap"`
	Recovered        int64         `json:"recovered"`
	NotRecorded      int64         `json:"notRecorded"`
	MaterialsMissing bool          `json:"materialsMissing"`

	ExpenseIDs []int64 `json:"-"`
}

type CaseLookback struct {
	Reading        LookbackReading `json:"reading"`
	QuotedCost     int64           `json:"quotedCost"`
	Spent          int64           `json:"spent"`
	Gap            int64           `json:"gap"`
	MissingCost    int             `json:"missingCost"`
	Absorbed       int64           `json:"absorbed"`
	Recovered      int64           `json:"recovered"`
	Saved          int64           `json:"saved"`
	UnrecordedCost int64           `json:"unrecordedCost"`
	Trades         []LookbackTrade `json:"trades"`
}

func CaseLookbackOf(input CaseProfitInput) CaseLookback {
	ledger, _ := settledLedgerOf(input)
	signed := newProfitLedger()
	signed.addItems(input.Quote.Items)
	lookback := CaseLookback{Trades: []LookbackTrade{}}
	var recordedCost int64
	for _, profit := range ledger.trades {
		key := TradeKey(profit.Trade)
		trade := LookbackTrade{
			Trade: profit.Trade, QuotedCost: profit.EstimatedCost, QuotedPrice: profit.Quoted, MissingCost: profit.MissingCost, Spent: profit.Spent,
			Gap: profit.Spent - profit.EstimatedCost, NotRecorded: profit.PendingClaims + profit.AgreedLeft,
			MaterialsMissing: profit.MaterialsMissing || profit.OpenOrders > 0, ExpenseIDs: ledger.expenses[key],
		}
		if found := signed.byKey[key]; found != nil {
			trade.SignedCost = found.EstimatedCost
		}
		if trade.QuotedCost == 0 && trade.MissingCost == 0 && trade.Spent == 0 && trade.NotRecorded == 0 {
			continue
		}
		trade.State = trade.state()
		if trade.MissingCost == 0 {
			trade.Recovered = max(0, min(trade.Spent, trade.QuotedCost)-trade.SignedCost)
		}
		lookback.add(trade)
		if trade.Spent != 0 {
			recordedCost += trade.QuotedCost
		}
	}
	lookback.Reading = lookback.reading(recordedCost)
	slices.SortStableFunc(lookback.Trades, func(a, b LookbackTrade) int {
		return cmp.Or(cmp.Compare(lookbackOrder[a.State], lookbackOrder[b.State]), cmp.Compare(abs(b.Gap), abs(a.Gap)))
	})
	return lookback
}

func (t LookbackTrade) state() LookbackState {
	switch {
	case t.MissingCost > 0:
		return LookbackUncosted
	case t.QuotedCost <= 0 && t.Spent > 0:
		if TradeKey(t.Trade) == "" {
			return LookbackUntraded
		}
		return LookbackUnquoted
	case t.Spent > t.QuotedCost:
		return LookbackOver
	case t.Spent == 0 && t.QuotedCost > 0:
		return LookbackUnrecorded
	case t.NotRecorded > 0 || t.MaterialsMissing || t.Spent*100 < t.QuotedCost*spentEnoughPercent:
		return LookbackIncomplete
	case t.Spent < t.QuotedCost:
		return LookbackUnder
	}
	return LookbackEven
}

func (l *CaseLookback) add(trade LookbackTrade) {
	l.QuotedCost += trade.QuotedCost
	l.Spent += trade.Spent
	l.Gap += trade.Gap
	l.MissingCost += trade.MissingCost
	l.Recovered += trade.Recovered
	switch trade.State {
	case LookbackOver, LookbackUnquoted, LookbackUntraded:
		l.Absorbed += trade.Gap
	case LookbackUnder:
		l.Saved -= trade.Gap
	case LookbackUnrecorded, LookbackIncomplete:
		l.UnrecordedCost -= min(0, trade.Gap)
	case LookbackEven, LookbackUncosted:
	}
	l.Trades = append(l.Trades, trade)
}

func (l CaseLookback) reading(recordedCost int64) LookbackReading {
	switch {
	case l.Spent == 0:
		return LookbackNothingYet
	case l.QuotedCost <= 0:
		return LookbackNothingCost
	case recordedCost*100 < l.QuotedCost*recordedEnoughPercent || l.Spent*100 < l.QuotedCost*spentEnoughPercent:
		return LookbackTooFew
	}
	return LookbackReadable
}

type LearnRefusal string

const (
	LearnPossible   LearnRefusal = ""
	LearnTooFar     LearnRefusal = "too_far"
	LearnNoItems    LearnRefusal = "no_items"
	LearnUpToDate   LearnRefusal = "up_to_date"
	LearnNotAtStake LearnRefusal = "not_over"
)

func (l CaseLookback) LearnRefusal(trade LookbackTrade) LearnRefusal {
	switch {
	case l.Reading != LookbackReadable || trade.State != LookbackOver || TradeKey(trade.Trade) == "" || trade.Gap*100 < trade.QuotedCost*learnFromPercent:
		return LearnNotAtStake
	case trade.Spent > trade.QuotedCost*learnUpToTimes:
		return LearnTooFar
	}
	return LearnPossible
}

func (t LookbackTrade) overPermille() int64 {
	return roundDiv(t.Gap*wholePermille, t.QuotedCost)
}

func (t LookbackTrade) learnedCost(cost int64) int64 {
	learned := roundDiv(cost*(wholePermille+t.overPermille()), wholePermille)
	if learned < roundCostFrom {
		return learned
	}
	return roundDiv(learned, roundCostTo) * roundCostTo
}

type CostKey struct {
	Trade, Name, Unit, BrandModel string
}

func CostKeyOf(trade, name, unit, brandModel string) CostKey {
	return CostKey{Trade: TradeKey(trade), Name: strings.TrimSpace(name), Unit: strings.TrimSpace(unit), BrandModel: strings.TrimSpace(brandModel)}
}

type LearnedCost struct {
	CaseCost int64
	NewCost  int64
}

var lumpSumUnits = []string{"", "式", "一式", "全", "全室", "批"}

func (t LookbackTrade) LearnedCosts(items []LineItem) map[CostKey]LearnedCost {
	type tally struct{ cost, quantity int64 }
	tallies := map[CostKey]tally{}
	for _, item := range items {
		key := CostKeyOf(item.Trade, item.Name, item.Unit, item.BrandModel)
		if key.Trade != TradeKey(t.Trade) || item.UnitCost <= 0 || item.QuantityMilli <= 0 || slices.Contains(lumpSumUnits, key.Unit) {
			continue
		}
		counted := tallies[key]
		tallies[key] = tally{counted.cost + item.UnitCost*item.QuantityMilli, counted.quantity + item.QuantityMilli}
	}
	learned := map[CostKey]LearnedCost{}
	for key, counted := range tallies {
		cost := roundDiv(counted.cost, counted.quantity)
		learned[key] = LearnedCost{CaseCost: cost, NewCost: t.learnedCost(cost)}
	}
	return learned
}

type FinishedLookback struct {
	Lookback      CaseLookback
	LearnedTrades []string
}

type TradeLesson struct {
	Key     string `json:"key"`
	Trade   string `json:"trade"`
	Cases   int    `json:"cases"`
	Percent int64  `json:"percent"`
}

type lessonTally struct {
	TradeLesson
	quoted, spent int64
	over          int
	closed        bool
}

func TradeLessonsOf(newestFirst []FinishedLookback) []TradeLesson {
	tallies := map[string]*lessonTally{}
	order := []string{}
	tallyOf := func(trade string) *lessonTally {
		key := TradeKey(trade)
		if tallies[key] == nil {
			tallies[key] = &lessonTally{TradeLesson: TradeLesson{Key: key, Trade: trade}}
			order = append(order, key)
		}
		return tallies[key]
	}
	for _, finished := range newestFirst {
		for _, trade := range finished.LearnedTrades {
			tallyOf(trade).closed = true
		}
		if finished.Lookback.Reading != LookbackReadable {
			continue
		}
		for _, trade := range finished.Lookback.Trades {
			if TradeKey(trade.Trade) != "" {
				tallyOf(trade.Trade).count(trade)
			}
		}
	}
	lessons := []TradeLesson{}
	for _, key := range order {
		tally := tallies[key]
		if tally.over < lessonMinCases {
			continue
		}
		if tally.Percent = roundDiv((tally.spent-tally.quoted)*100, tally.quoted); tally.Percent >= lessonMinPercent {
			lessons = append(lessons, tally.TradeLesson)
		}
	}
	slices.SortStableFunc(lessons, func(a, b TradeLesson) int { return cmp.Compare(b.Percent, a.Percent) })
	return lessons
}

func (tally *lessonTally) count(trade LookbackTrade) {
	comparable := trade.State == LookbackOver || trade.State == LookbackUnder || trade.State == LookbackEven
	if tally.closed || tally.Cases == lessonCases || !comparable {
		return
	}
	tally.Cases++
	tally.quoted += trade.QuotedCost
	tally.spent += trade.Spent
	if trade.State == LookbackOver {
		tally.over++
	}
}
