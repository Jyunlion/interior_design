package domain

import (
	"cmp"
	"slices"
	"time"
)

type InstallmentTerms struct {
	Name         string             `json:"name"`
	Amount       int64              `json:"amount"`
	PercentMilli int64              `json:"percentMilli"`
	Kind         BillingTriggerKind `json:"kind"`
	Trade        string             `json:"trade"`
}

type InstallmentChange struct {
	ID     int64            `json:"id"`
	Number int              `json:"number"`
	Before InstallmentTerms `json:"before"`
	After  InstallmentTerms `json:"after"`
}

type CashMove struct {
	On     string
	Amount int64
}

type GapInstallment struct {
	ID        int64
	Terms     InstallmentTerms
	Waits     BillingTriggerKind
	WaitsFor  string
	BillOn    string
	ReceiveOn string
	Receives  int64
	Open      bool
}

type GapTrade struct {
	Trade    string
	EntersOn string
	LeavesOn string
}

type CashGapPlan struct {
	Today        string
	Opening      int64
	Payments     []CashMove
	Installments []GapInstallment
	Trades       []GapTrade
	Scheduled    bool
	Billing      bool
}

type NextInstallment struct {
	Number int    `json:"number"`
	Name   string `json:"name"`
	On     string `json:"on"`
}

type CashLow struct {
	On     string           `json:"on"`
	Amount int64            `json:"amount"`
	Before *NextInstallment `json:"before,omitempty"`
}

func (low CashLow) short() bool {
	return low.Amount < 0
}

type CashGapSuggestion struct {
	Changes []InstallmentChange `json:"changes"`
	Lowest  CashLow             `json:"lowest"`
}

func (p CashGapPlan) Lowest() CashLow {
	moves := slices.Clone(p.Payments)
	for _, installment := range p.Installments {
		if installment.Receives != 0 {
			moves = append(moves, CashMove{On: installment.ReceiveOn, Amount: installment.Receives})
		}
	}
	slices.SortStableFunc(moves, func(a, b CashMove) int { return cmp.Compare(a.On, b.On) })
	low, balance, moved := CashLow{On: p.Today, Amount: p.Opening}, p.Opening, 0
	for moved < len(moves) && moves[moved].On <= p.Today {
		balance += moves[moved].Amount
		low.Amount = balance
		moved++
	}
	for moved < len(moves) {
		on := moves[moved].On
		for moved < len(moves) && moves[moved].On == on {
			balance += moves[moved].Amount
			moved++
		}
		if balance < low.Amount {
			low = CashLow{On: on, Amount: balance}
		}
	}
	low.Before = p.nextReceipt(low.On)
	return low
}

func (p CashGapPlan) nextReceipt(after string) *NextInstallment {
	var next *NextInstallment
	for i, installment := range p.Installments {
		if installment.Receives > 0 && installment.ReceiveOn > after && (next == nil || installment.ReceiveOn < next.On) {
			next = &NextInstallment{Number: i + 1, Name: installment.Terms.Name, On: installment.ReceiveOn}
		}
	}
	return next
}

const (
	maxGapSuggestions    = 3
	worthwhileLift       = 1000
	shiftStepPercent     = 5
	maxShiftPercent      = 20
	minSharePercent      = 10
	maxFirstSharePercent = 40
	maxSharePercent      = 50
	wholeThousand        = 1000
)

func (p CashGapPlan) Suggestions() []CashGapSuggestion {
	suggestions := []CashGapSuggestion{}
	low := p.Lowest()
	if !low.short() {
		return suggestions
	}
	offer := func(suggestion *CashGapSuggestion) {
		if suggestion != nil {
			suggestions = append(suggestions, *suggestion)
		}
	}
	for i := range p.Installments {
		offer(p.billEarlier(i, low))
	}
	if several := p.billSeveralEarlier(low); several != nil && len(several.Changes) > 1 {
		offer(several)
	}
	offer(p.shiftShare(low))
	slices.SortStableFunc(suggestions, func(a, b CashGapSuggestion) int { return betterLow(a.Lowest, b.Lowest) })
	return suggestions[:min(len(suggestions), maxGapSuggestions)]
}

func betterLow(a, b CashLow) int {
	return cmp.Compare(min(b.Amount, 0), min(a.Amount, 0))
}

func (p CashGapPlan) with(changes ...GapInstallment) CashGapPlan {
	changed := p
	changed.Installments = slices.Clone(p.Installments)
	for _, change := range changes {
		index := slices.IndexFunc(changed.Installments, func(installment GapInstallment) bool { return installment.ID == change.ID })
		changed.Installments[index] = change
	}
	return changed
}

func (p CashGapPlan) suggest(low CashLow, changed ...GapInstallment) *CashGapSuggestion {
	lowest := p.with(changed...).Lowest()
	if lowest.Amount-low.Amount < worthwhileLift {
		return nil
	}
	suggestion := CashGapSuggestion{Lowest: lowest}
	for i, before := range p.Installments {
		for _, after := range changed {
			if after.ID == before.ID {
				suggestion.Changes = append(suggestion.Changes, InstallmentChange{ID: before.ID, Number: i + 1, Before: before.Terms, After: after.Terms})
			}
		}
	}
	return &suggestion
}

func (p CashGapPlan) billEarlier(index int, low CashLow) *CashGapSuggestion {
	var best *CashGapSuggestion
	ownStart := p.entersOn(p.ownTrade(p.Installments[index]))
	for _, earlier := range p.earlierStarts(index) {
		suggestion := p.suggest(low, earlier)
		if suggestion != nil && (best == nil || betterLow(suggestion.Lowest, best.Lowest) < 0) {
			best = suggestion
		}
		if best != nil && earlier.BillOn == ownStart {
			return best
		}
	}
	return best
}

func (p CashGapPlan) billSeveralEarlier(low CashLow) *CashGapSuggestion {
	plan, changed := p, []GapInstallment{}
	for range p.Installments {
		lowest := plan.Lowest()
		if !lowest.short() || lowest.Before == nil {
			break
		}
		starts := plan.earlierStarts(lowest.Before.Number - 1)
		index := slices.IndexFunc(starts, func(start GapInstallment) bool { return start.ReceiveOn <= lowest.On })
		if index < 0 || slices.ContainsFunc(changed, func(other GapInstallment) bool { return other.ID == starts[index].ID }) {
			break
		}
		changed = append(changed, starts[index])
		plan = plan.with(starts[index])
	}
	return p.suggest(low, changed...)
}

func (p CashGapPlan) earlierStarts(index int) []GapInstallment {
	starts := []GapInstallment{}
	installment := p.Installments[index]
	if index == 0 || !installment.Open || installment.waitsForTheEnd() {
		return starts
	}
	own := p.ownTrade(installment)
	trades := []string{}
	if own != "" {
		trades = append(trades, own)
	}
	for _, trade := range p.latestEntryFirst() {
		if !SameTrade(trade.Trade, own) {
			trades = append(trades, trade.Trade)
		}
	}
	for _, trade := range trades {
		if start, ok := p.billedAtStartOf(index, trade); ok {
			starts = append(starts, start)
		}
	}
	return starts
}

func (i GapInstallment) waitsForTheEnd() bool {
	return i.Waits == BillingTriggerAccepted || i.Waits == BillingTriggerQuoteConfirmed || BilledOnAcceptance(i.Terms.Name, true)
}

func (p CashGapPlan) latestEntryFirst() []GapTrade {
	trades := slices.Clone(p.Trades)
	slices.SortStableFunc(trades, func(a, b GapTrade) int { return cmp.Compare(b.EntersOn, a.EntersOn) })
	return trades
}

func (p CashGapPlan) ownTrade(installment GapInstallment) string {
	if installment.WaitsFor != "" {
		return installment.WaitsFor
	}
	if InstallmentNamesTradeMoment(installment.Terms.Name) != BillingTriggerTradeDone {
		return ""
	}
	own := GapTrade{}
	for _, trade := range p.Trades {
		if InstallmentNamesTrade(installment.Terms.Name, trade.Trade) && trade.LeavesOn > own.LeavesOn {
			own = trade
		}
	}
	return own.Trade
}

func (p CashGapPlan) entersOn(trade string) string {
	entersOn := ""
	for _, visit := range p.Trades {
		if SameTrade(visit.Trade, trade) && (entersOn == "" || visit.EntersOn < entersOn) {
			entersOn = visit.EntersOn
		}
	}
	return entersOn
}

func (p CashGapPlan) billedAtStartOf(index int, trade string) (GapInstallment, bool) {
	installment, entersOn := p.Installments[index], p.entersOn(trade)
	if entersOn == "" || entersOn >= installment.BillOn || entersOn <= p.Installments[index-1].BillOn {
		return installment, false
	}
	terms, ok := p.termsAtStartOf(installment, trade)
	if !ok || slices.ContainsFunc(p.Installments, func(other GapInstallment) bool { return other.ID != installment.ID && other.Terms.Name == terms.Name }) {
		return installment, false
	}
	installment.Terms, installment.BillOn, installment.ReceiveOn = terms, entersOn, p.receivedAfterBilling(entersOn)
	return installment, true
}

func (p CashGapPlan) receivedAfterBilling(billOn string) string {
	day, err := time.Parse(time.DateOnly, max(billOn, p.Today))
	if err != nil {
		return ""
	}
	return day.AddDate(0, 0, PaymentDueDays).Format(time.DateOnly)
}

const tradeEntersSuffix = "進場"

func (p CashGapPlan) termsAtStartOf(installment GapInstallment, trade string) (InstallmentTerms, bool) {
	terms := installment.Terms
	saysAnotherMoment := InstallmentNamesTradeMoment(terms.Name) != BillingTriggerNone
	if saysAnotherMoment || !p.Scheduled {
		terms.Name = nameAtStartOf(terms.Name, trade)
	}
	if p.Scheduled {
		terms.Kind, terms.Trade = BillingTriggerTradeStart, trade
		return terms, true
	}
	return terms, terms.Kind == BillingTriggerNone && namesStartOf(terms.Name, trade)
}

func nameAtStartOf(name, trade string) string {
	if renamed := tradeFinished.ReplaceAllString(name, tradeEntersSuffix); namesStartOf(renamed, trade) {
		return renamed
	}
	return trade + tradeEntersSuffix
}

func namesStartOf(name, trade string) bool {
	kind, named := BilledOnTrade(name)
	return kind == BillingTriggerTradeStart && SameTrade(named, trade)
}

func (p CashGapPlan) shiftShare(low CashLow) *CashGapSuggestion {
	to := -1
	for i, installment := range p.Installments {
		if installment.Open && installment.ReceiveOn <= low.On {
			to = i
		}
	}
	if p.Billing || to < 0 {
		return nil
	}
	var best *CashGapSuggestion
	for from, installment := range p.Installments {
		if !installment.Open || installment.ReceiveOn <= low.On {
			continue
		}
		for percent := int64(shiftStepPercent); percent <= maxShiftPercent; percent += shiftStepPercent {
			less, more, ok := p.moveShare(from, to, percent)
			if !ok {
				break
			}
			if suggestion := p.suggest(low, less, more); suggestion != nil && (best == nil || betterLow(suggestion.Lowest, best.Lowest) < 0) {
				best = suggestion
			}
		}
	}
	return best
}

func (p CashGapPlan) moveShare(from, to int, percent int64) (less, more GapInstallment, ok bool) {
	amounts, shares := make([]int64, len(p.Installments)), make([]int64, len(p.Installments))
	var total int64
	for i, installment := range p.Installments {
		amounts[i], shares[i] = installment.Terms.Amount, installment.Terms.PercentMilli
		total += installment.Terms.Amount
	}
	most := int64(maxSharePercent)
	if to == 0 {
		most = maxFirstSharePercent
	}
	less, more = p.Installments[from], p.Installments[to]
	moved := roundDiv(total*percent, 100*wholeThousand) * wholeThousand
	percentSplit := IsPercentSplit(amounts, shares)
	if percentSplit {
		moved = roundDiv(total*percent, 100)
	}
	if less.Terms.Amount-moved < total*minSharePercent/100 || more.Terms.Amount+moved > total*most/100+1 {
		return less, more, false
	}
	if percentSplit {
		shares[from] -= percent * MilliPercent
		shares[to] += percent * MilliPercent
		less.Terms.PercentMilli, more.Terms.PercentMilli = shares[from], shares[to]
		moved = SplitByShares(total, shares)[to] - more.Terms.Amount
	}
	less.Terms.Amount -= moved
	less.Receives -= moved
	more.Terms.Amount += moved
	more.Receives += moved
	return less, more, true
}
