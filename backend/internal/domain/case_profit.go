package domain

import "strings"

type ProfitContract struct {
	Revenue int64
	Items   []LineItem
}

type ProfitExpense struct {
	ID           int64
	Trade        string
	Payee        string
	Amount       int64
	AssignmentID int64
	Material     bool
}

type ProfitCrew struct {
	AssignmentID  int64
	Trade         string
	Crew          string
	Agreed        int64
	HasAgreement  bool
	StillOpen     bool
	PendingClaims int64
	LaborOnly     *bool
}

type LaborOnlyPrice struct {
	Trade string
	Crew  string
	Lines []string
}

type CaseProfitInput struct {
	Completed       bool
	LaborOnlyPrices []LaborOnlyPrice
	AdvancedTrades  []string
	Quote           ProfitContract
	Changes         ProfitContract
	Expenses        []ProfitExpense
	Crews           []ProfitCrew
	OpenOrderTrades []string
}

type TradeProfit struct {
	Trade         string `json:"trade"`
	Quoted        int64  `json:"quoted"`
	EstimatedCost int64  `json:"estimatedCost"`
	MissingCost   int    `json:"missingCost"`
	Spent         int64  `json:"spent"`
	PendingClaims int64  `json:"pendingClaims"`
	AgreedLeft    int64  `json:"agreedLeft"`
	OtherPayees   int64  `json:"otherPayees"`
	OpenOrders    int    `json:"openOrders"`
	Cost          int64  `json:"cost"`
	Over          int64  `json:"over"`
	Below         int64  `json:"below"`
	Unknown       bool   `json:"unknown"`

	MaterialsExcluded bool `json:"materialsExcluded"`
	MaterialsMissing  bool `json:"materialsMissing"`

	agreed         bool
	stillOpen      bool
	fromSpentOrPay bool
}

type SigningProfit struct {
	Revenue     int64 `json:"revenue"`
	Cost        int64 `json:"cost"`
	Profit      int64 `json:"profit"`
	MissingCost int   `json:"missingCost"`
}

type CaseProfit struct {
	Completed          bool           `json:"completed"`
	Revenue            int64          `json:"revenue"`
	ChangeRevenue      int64          `json:"changeRevenue"`
	Cost               int64          `json:"cost"`
	Profit             int64          `json:"profit"`
	ChangeProfit       int64          `json:"changeProfit"`
	UnknownTrades      []string       `json:"unknownTrades"`
	AtMost             bool           `json:"atMost"`
	UncostedDeductions int            `json:"uncostedDeductions"`
	Signing            *SigningProfit `json:"signing"`
	Trades             []TradeProfit  `json:"trades"`

	FinishedCost     int64    `json:"finishedCost,omitempty"`
	UnrecordedTrades []string `json:"unrecordedTrades,omitempty"`
}

func (p CaseProfit) CostsIncomplete() bool {
	return p.Completed && (p.AtMost || len(p.UnrecordedTrades) > 0 || p.FinishedCost > p.Cost)
}

func (p CaseProfit) TradesWithoutMaterials() []string {
	trades := []string{}
	for _, trade := range p.Trades {
		if !trade.Unknown && (trade.MaterialsMissing || trade.OpenOrders > 0) {
			trades = append(trades, trade.Trade)
		}
	}
	return trades
}

func (t TradeProfit) known() int64 {
	return t.Spent + t.PendingClaims + t.AgreedLeft
}

func (t TradeProfit) unrecorded() bool {
	return t.EstimatedCost > 0 && t.known() == 0
}

func (t TradeProfit) finishedCost() int64 {
	if t.unrecorded() || t.MaterialsMissing || t.OpenOrders > 0 {
		return max(t.known(), t.EstimatedCost)
	}
	return t.known()
}

func (p CaseProfit) EstimatedCost() (cost int64, missing int) {
	for _, trade := range p.Trades {
		cost += trade.EstimatedCost
		missing += trade.MissingCost
	}
	return cost, missing
}

type ProfitLevel string

const (
	ProfitFine        ProfitLevel = ""
	ProfitBelowTarget ProfitLevel = "below_target"
	ProfitLoss        ProfitLevel = "loss"
)

var profitLevelRank = map[ProfitLevel]int{ProfitFine: 0, ProfitBelowTarget: 1, ProfitLoss: 2}

func (level ProfitLevel) WorseThan(other ProfitLevel) bool {
	return profitLevelRank[level] > profitLevelRank[other]
}

func belowTargetMargin(profit, revenue int64, targetPercent int) bool {
	return revenue > 0 && targetPercent > 0 && roundDiv(profit*1000, revenue) < int64(targetPercent)*10
}

func (p CaseProfit) DropLevel(targetPercent int) ProfitLevel {
	if p.Completed {
		return ProfitFine
	}
	if p.Profit < 0 && (p.Signing == nil || p.Signing.Profit >= 0) {
		return ProfitLoss
	}
	if belowTargetMargin(p.Profit, p.Revenue, targetPercent) &&
		(p.Signing == nil || !belowTargetMargin(p.Signing.Profit, p.Signing.Revenue, targetPercent)) {
		return ProfitBelowTarget
	}
	return ProfitFine
}

type agreedVisit struct {
	assignmentID int64
	agreed       int64
	covered      int64
}

type crewCommitment struct {
	trade   string
	agreed  int64
	covered int64
	visits  []*agreedVisit
}

func (c crewCommitment) left() int64 {
	return max(0, c.agreed-c.covered)
}

func (c crewCommitment) leftByVisit() []int64 {
	lefts := make([]int64, len(c.visits))
	coveredElsewhere := -c.left()
	for i, visit := range c.visits {
		lefts[i] = max(0, visit.agreed-visit.covered)
		coveredElsewhere += lefts[i]
	}
	for i := range lefts {
		taken := min(coveredElsewhere, lefts[i])
		lefts[i] -= taken
		coveredElsewhere -= taken
	}
	return lefts
}

type profitLedger struct {
	trades      []*TradeProfit
	byKey       map[string]*TradeProfit
	commitments map[string][]*crewCommitment
	linked      map[int64]*crewCommitment
	visits      map[int64]*agreedVisit
	assignments map[int64]string
	expenses    map[string][]int64
}

func newProfitLedger() *profitLedger {
	return &profitLedger{
		byKey: map[string]*TradeProfit{}, commitments: map[string][]*crewCommitment{}, linked: map[int64]*crewCommitment{},
		visits: map[int64]*agreedVisit{}, assignments: map[int64]string{}, expenses: map[string][]int64{},
	}
}

func (l *profitLedger) trade(name string) *TradeProfit {
	key := TradeKey(name)
	if found, ok := l.byKey[key]; ok {
		return found
	}
	added := &TradeProfit{Trade: strings.TrimSpace(name)}
	l.byKey[key] = added
	l.trades = append(l.trades, added)
	return added
}

func (l *profitLedger) commitment(crew, trade string) *crewCommitment {
	for _, found := range l.commitments[crew] {
		if TradeKey(found.trade) == TradeKey(trade) {
			return found
		}
	}
	return nil
}

func settledLedgerOf(input CaseProfitInput) (ledger *profitLedger, uncostedDeductions int) {
	ledger = newProfitLedger()
	uncostedDeductions = ledger.addItems(append(append([]LineItem{}, input.Quote.Items...), input.Changes.Items...))
	ledger.addCrews(input.Crews)
	ledger.addExpenses(input.Expenses)
	ledger.addCommitments()
	for _, trade := range input.OpenOrderTrades {
		ledger.trade(trade).OpenOrders++
	}
	materials := materialLedgerOf(input)
	for _, trade := range ledger.trades {
		trade.settle(input.Completed)
		materials.mark(trade)
	}
	return ledger, uncostedDeductions
}

func CaseProfitOf(input CaseProfitInput) CaseProfit {
	ledger, uncostedDeductions := settledLedgerOf(input)
	profit := CaseProfit{
		Completed: input.Completed, Revenue: input.Quote.Revenue + input.Changes.Revenue, ChangeRevenue: input.Changes.Revenue,
		UncostedDeductions: uncostedDeductions, UnknownTrades: []string{}, Trades: []TradeProfit{}, Signing: signingProfit(input.Quote),
	}
	for _, trade := range ledger.trades {
		profit.AtMost = profit.AtMost || trade.Unknown || trade.MaterialsMissing
		profit.Cost += trade.Cost
		if trade.Unknown {
			profit.UnknownTrades = append(profit.UnknownTrades, trade.Trade)
		}
		profit.Trades = append(profit.Trades, *trade)
		if input.Completed {
			profit.FinishedCost += trade.finishedCost()
			if trade.unrecorded() {
				profit.UnrecordedTrades = append(profit.UnrecordedTrades, trade.Trade)
			}
		}
	}
	profit.Profit = profit.Revenue - profit.Cost
	if profit.Signing != nil {
		estimated, _ := profit.EstimatedCost()
		profit.ChangeProfit = input.Changes.Revenue - (estimated - profit.Signing.Cost)
	}
	return profit
}

func signingProfit(quote ProfitContract) *SigningProfit {
	signing := SigningProfit{Revenue: quote.Revenue}
	for _, item := range quote.Items {
		if item.UnitCost > 0 {
			signing.Cost += item.costAmount(item.UnitCost)
		} else if item.Amount() > 0 {
			signing.MissingCost++
		}
	}
	if signing.Cost == 0 {
		return nil
	}
	signing.Profit = signing.Revenue - signing.Cost
	return &signing
}

func (item LineItem) costAmount(unitCost int64) int64 {
	return LineItem{QuantityMilli: item.QuantityMilli, UnitPrice: unitCost}.Amount()
}

type itemKey struct {
	trade, name, unit string
}

func (item LineItem) profitKey() itemKey {
	return itemKey{TradeKey(item.Trade), strings.Join(strings.Fields(item.Name), ""), strings.TrimSpace(item.Unit)}
}

func (l *profitLedger) addItems(items []LineItem) int {
	costs := map[itemKey]int64{}
	uncosted := map[itemKey]int64{}
	for _, item := range items {
		if item.UnitCost > 0 {
			costs[item.profitKey()] = item.UnitCost
		} else if item.Amount() > 0 {
			uncosted[item.profitKey()] += item.Amount()
		}
	}
	unmatched := 0
	for _, item := range items {
		if item.UnitCost > 0 || item.Amount() >= 0 {
			continue
		}
		key := item.profitKey()
		if uncosted[key] > 0 {
			uncosted[key] += item.Amount()
		} else if costs[key] == 0 {
			unmatched++
		}
	}
	for _, item := range items {
		trade, key := l.trade(item.Trade), item.profitKey()
		trade.Quoted += item.Amount()
		switch {
		case item.UnitCost > 0:
			trade.EstimatedCost += item.costAmount(item.UnitCost)
		case item.Amount() < 0:
			if _, deductsUncosted := uncosted[key]; !deductsUncosted {
				trade.EstimatedCost += item.costAmount(costs[key])
			}
		case uncosted[key] > 0:
			trade.MissingCost++
		}
	}
	return unmatched
}

func (l *profitLedger) addCrews(crews []ProfitCrew) {
	for _, crew := range crews {
		trade := l.trade(crew.Trade)
		commitment := l.commitment(crew.Crew, crew.Trade)
		if commitment == nil {
			commitment = &crewCommitment{trade: crew.Trade}
			l.commitments[crew.Crew] = append(l.commitments[crew.Crew], commitment)
		}
		l.assignments[crew.AssignmentID] = crew.Trade
		trade.PendingClaims += crew.PendingClaims
		trade.stillOpen = trade.stillOpen || crew.StillOpen
		if crew.HasAgreement {
			trade.agreed = true
			commitment.agreed += crew.Agreed
			commitment.covered += crew.PendingClaims
			visit := &agreedVisit{assignmentID: crew.AssignmentID, agreed: crew.Agreed, covered: crew.PendingClaims}
			commitment.visits = append(commitment.visits, visit)
			l.linked[crew.AssignmentID], l.visits[crew.AssignmentID] = commitment, visit
		}
	}
}

type placedExpense struct {
	trade      string
	covers     []*crewCommitment
	fromOthers bool
}

func (l *profitLedger) addExpenses(expenses []ProfitExpense) {
	for _, expense := range expenses {
		placed := l.placeExpense(expense)
		trade := l.trade(placed.trade)
		trade.Spent += expense.Amount
		l.expenses[TradeKey(placed.trade)] = append(l.expenses[TradeKey(placed.trade)], expense.ID)
		if placed.fromOthers {
			trade.OtherPayees += expense.Amount
		}
		coverCommitments(placed.covers, expense.Amount)
		if visit := l.visits[expense.AssignmentID]; visit != nil {
			visit.covered += expense.Amount
		}
	}
}

func coverCommitments(commitments []*crewCommitment, amount int64) {
	for i, commitment := range commitments {
		covered := amount
		if i < len(commitments)-1 {
			covered = min(amount, commitment.left())
		}
		commitment.covered += covered
		amount -= covered
	}
}

func (l *profitLedger) placeExpense(expense ProfitExpense) placedExpense {
	if scheduled, ok := l.assignments[expense.AssignmentID]; ok {
		placed := placedExpense{trade: expense.Trade}
		if TradeKey(expense.Trade) == "" {
			placed.trade = scheduled
		}
		if commitment := l.linked[expense.AssignmentID]; commitment != nil {
			placed.covers = []*crewCommitment{commitment}
		}
		return placed
	}
	if own := l.commitments[expense.Payee]; expense.Payee != "" && TradeKey(expense.Trade) == "" && len(own) > 0 {
		placed := placedExpense{trade: expense.Trade, covers: own}
		if len(own) == 1 {
			placed.trade = own[0].trade
		}
		return placed
	}
	for _, crew := range []string{expense.Payee, ""} {
		if commitment := l.commitment(crew, expense.Trade); commitment != nil {
			return placedExpense{trade: expense.Trade, covers: []*crewCommitment{commitment}}
		}
	}
	return placedExpense{trade: expense.Trade, fromOthers: true}
}

func (l *profitLedger) addCommitments() {
	for _, commitments := range l.commitments {
		for _, commitment := range commitments {
			l.trade(commitment.trade).AgreedLeft += commitment.left()
		}
	}
}

func (t *TradeProfit) settle(completed bool) {
	if !t.agreed {
		t.OtherPayees = 0
	}
	if completed {
		t.Cost, t.fromSpentOrPay = t.Spent, true
		t.markOver()
		return
	}
	known := t.known()
	priced := t.EstimatedCost != 0 || t.MissingCost > 0
	allAgreed := t.agreed && !t.stillOpen && t.OpenOrders == 0
	switch {
	case allAgreed:
		t.Cost = known
	case known == 0:
		t.Cost = t.EstimatedCost
	default:
		t.Cost = max(known, t.EstimatedCost)
	}
	t.fromSpentOrPay = allAgreed || (known > 0 && t.Cost == known)
	waiting := t.stillOpen || t.OpenOrders > 0
	t.Unknown = !allAgreed && (t.MissingCost > 0 || (!priced && waiting && (known == 0 || t.agreed)))
	t.markOver()
	if allAgreed && t.MissingCost == 0 && t.Cost < t.EstimatedCost {
		t.Below = t.EstimatedCost - t.Cost
	}
}

func (t *TradeProfit) markOver() {
	limit := t.EstimatedCost
	if t.MissingCost > 0 {
		limit = t.Quoted
	}
	t.Over = max(0, t.Cost-max(0, limit))
}
