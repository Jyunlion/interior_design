package store

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CashGapReason string

const (
	CashGapNoCost         CashGapReason = "cost"
	CashGapNoMaterialCost CashGapReason = "materials"
	CashGapNotScheduled   CashGapReason = "not_scheduled"
	CashGapNoArrival      CashGapReason = "no_arrival_day"
	CashGapNoPayDay       CashGapReason = "no_pay_day"
	CashGapVisitsOver     CashGapReason = "visits_over"
	CashGapNoStart        CashGapReason = "start_on"
	CashGapNoBillingDay   CashGapReason = "billing_day"
	CashGapNoInstallments CashGapReason = "installments"
	CashGapRetention      CashGapReason = "retention"
)

type CashGapLeftOut struct {
	Reason CashGapReason `json:"reason"`
	Names  []string      `json:"names"`
	Amount int64         `json:"amount,omitempty"`
}

type CaseCashGap struct {
	Today       string                     `json:"today"`
	Days        int                        `json:"days"`
	Quote       QuoteStatus                `json:"quote"`
	UsualOrder  bool                       `json:"usualOrder"`
	Opening     int64                      `json:"opening"`
	Items       []CashFlowItem             `json:"items"`
	Lowest      *domain.CashLow            `json:"lowest"`
	AtLeast     int64                      `json:"atLeast,omitempty"`
	Missing     []CashGapLeftOut           `json:"missing"`
	LeftOut     []CashGapLeftOut           `json:"leftOut"`
	Suggestions []domain.CashGapSuggestion `json:"suggestions"`
}

const (
	caseCashGapHorizonDays = 3 * 365
	caseCashGapMargin      = 7
	roughAmount            = 10_000
)

type cashGapCase struct {
	StartOn        string             `json:"startOn"`
	Received       int64              `json:"received"`
	Spent          int64              `json:"spent"`
	OffWeekdays    string             `json:"offWeekdays"`
	WorkOnHolidays bool               `json:"workOnHolidays"`
	ExtraOff       string             `json:"extraOff"`
	NoticeOff      string             `json:"noticeOff"`
	Quote          QuoteStatus        `json:"quote"`
	Unsigned       *profitContractRow `json:"unsigned"`
}

func (c cashGapCase) calendar() domain.WorkCalendar {
	return crewCalendarScan{offWeekdays: c.OffWeekdays, workOnHolidays: c.WorkOnHolidays, extraOff: c.ExtraOff, noticeOff: c.NoticeOff}.workCalendar()
}

var cashGapCaseQuery = `SELECT CAST(json_build_object('startOn', c.start_on,
	'received', COALESCE((SELECT SUM(m.paid_amount) FROM payment_milestones m WHERE m.case_id = c.id AND m.kind = '` + string(MilestoneConstruction) + `'), 0)
		- COALESCE((SELECT SUM(r.amount) FROM client_refunds r WHERE r.case_id = c.id), 0),
	'spent', COALESCE((SELECT SUM(e.amount) FROM case_expenses e WHERE e.case_id = c.id AND e.paid = 1 AND NOT e.reimbursable), 0),
	'offWeekdays', c.off_weekdays, 'workOnHolidays', c.work_on_holidays, 'extraOff', c.extra_off_dates, 'noticeOff', ` + crewStopNoticeOffColumn + `,
	'quote', COALESCE(q.status, ''),
	'unsigned', CASE WHEN q.status <> '` + string(QuoteConfirmed) + `' THEN json_build_object('total', q.total, 'tax', q.tax, 'items', ` + profitItemsOf + `'` + string(ownerQuote) + `' AND li.owner_id = q.id)) END) AS TEXT)
 FROM cases c LEFT JOIN LATERAL (SELECT id, status, total, tax FROM quotes WHERE case_id = c.id ORDER BY status = '` + string(QuoteConfirmed) + `' DESC, version DESC LIMIT 1) q ON TRUE
 WHERE c.id = ?`

type cashGapFacts struct {
	about       cashGapCase
	costs       []caseCosts
	visits      map[int64]payVisit
	arrivals    orderArrivals
	receivables []Receivable
	payables    []Payable
	milestones  []plannedMilestone
	triggers    map[int64]triggeredMilestone
	work        constructionWork
}

func (s *Store) readCashGapFacts(ctx context.Context, caseID int64) (cashGapFacts, error) {
	var facts cashGapFacts
	err := s.Together(ctx,
		func(ctx context.Context) error {
			var raw string
			if err := s.db.QueryRowContext(ctx, cashGapCaseQuery, caseID).Scan(&raw); err != nil {
				return notFoundIfNoRows(err)
			}
			return json.Unmarshal([]byte(raw), &facts.about)
		},
		readInto(&facts.costs, func(ctx context.Context) ([]caseCosts, error) { return s.listCaseCosts(ctx, `c.id = ?`, caseID) }),
		readInto(&facts.visits, func(ctx context.Context) (map[int64]payVisit, error) { return s.listPayVisits(ctx, oneCase(caseID)) }),
		readInto(&facts.arrivals, func(ctx context.Context) (orderArrivals, error) {
			return s.listOpenOrderArrivals(ctx, oneCase(caseID))
		}),
		readInto(&facts.receivables, func(ctx context.Context) ([]Receivable, error) {
			return s.listReceivables(ctx, oneCase(caseID), s.Now())
		}),
		readInto(&facts.payables, func(ctx context.Context) ([]Payable, error) {
			return s.unpaidExpenses(ctx, `c.id = ? AND NOT e.reimbursable`, caseID)
		}),
		func(ctx context.Context) error {
			planned, _, err := s.planMilestones(ctx, oneCase(caseID))
			facts.milestones = planned[caseID]
			return err
		},
		readInto(&facts.triggers, func(ctx context.Context) (map[int64]triggeredMilestone, error) {
			return milestoneTriggers(ctx, s.db, s.today(), []int64{caseID})
		}),
		readInto(&facts.work, func(ctx context.Context) (constructionWork, error) { return readConstructionWork(ctx, s.db, caseID) }))
	return facts, err
}

func (s *Store) CaseCashGap(ctx context.Context, caseID int64) (CaseCashGap, error) {
	facts, err := s.readCashGapFacts(ctx, caseID)
	if err != nil {
		return CaseCashGap{}, err
	}
	today := calendarDate(s.Now().In(domain.Taipei))
	builder := newCashGapBuilder(facts, cashFlowWindow{today: today, until: today.AddDate(0, 0, caseCashGapHorizonDays)})
	if !builder.scheduled && facts.about.StartOn != "" {
		history, err := s.crewHistory(ctx, caseID)
		if err != nil {
			return CaseCashGap{}, err
		}
		if err := builder.followUsualOrder(history); err != nil {
			return CaseCashGap{}, err
		}
	}
	return builder.build(), nil
}

type draftVisit struct {
	id    int64
	trade string
	payVisit
}

type cashGapBuilder struct {
	cashGapFacts
	window    cashFlowWindow
	scheduled bool
	drafted   []draftVisit
	flow      CashFlow
	gap       CaseCashGap
}

func newCashGapBuilder(facts cashGapFacts, window cashFlowWindow) *cashGapBuilder {
	b := &cashGapBuilder{cashGapFacts: facts, window: window}
	for _, visit := range facts.visits {
		b.scheduled = b.scheduled || !visit.calledOff
	}
	facts.milestones = slices.DeleteFunc(facts.milestones, func(m plannedMilestone) bool { return m.kind != MilestoneConstruction })
	for i := range facts.milestones {
		facts.milestones[i].trigger = facts.triggers[facts.milestones[i].id]
	}
	b.milestones = facts.milestones
	b.gap = CaseCashGap{Today: dateString(window.today), Quote: facts.about.Quote, UsualOrder: !b.scheduled, Opening: facts.about.Received - facts.about.Spent,
		Items: []CashFlowItem{}, Missing: []CashGapLeftOut{}, LeftOut: []CashGapLeftOut{}, Suggestions: []domain.CashGapSuggestion{}}
	return b
}

func agreedInQuote(items []domain.LineItem) []agreedTradeScan {
	lines := make([]agreedTradeScan, len(items))
	for i, item := range items {
		net := item.QuantityMilli * item.UnitPrice
		lines[i] = agreedTradeScan{Trade: item.Trade, Net: net, Deducted: net < 0}
	}
	return lines
}

func (b *cashGapBuilder) followUsualOrder(history crewHistory) error {
	if b.about.Unsigned != nil {
		b.work.Agreed = agreedInQuote(b.about.Unsigned.Items)
	}
	calendar := b.about.calendar()
	first, err := calendar.NextWorkingDay(max(dateString(b.window.today.AddDate(0, 0, 1)), b.about.StartOn))
	if err != nil {
		return fmt.Errorf("first working day: %w", err)
	}
	entersOn := first
	for i, trade := range history.usualOrder(b.work) {
		leavesOn, err := calendar.AddWorkingDays(entersOn, trade.Days-1)
		if err != nil {
			return fmt.Errorf("usual order of trades: %w", err)
		}
		visit := payVisit{trade: trade.Trade, entersOn: entersOn, leavesOn: leavesOn, workingDays: trade.Days}
		b.drafted = append(b.drafted, draftVisit{id: -int64(i + 1), trade: trade.Trade, payVisit: visit})
		if entersOn, err = calendar.AddWorkingDays(leavesOn, 1); err != nil {
			return fmt.Errorf("usual order of trades: %w", err)
		}
	}
	b.billAlongUsualOrder()
	return nil
}

func (b *cashGapBuilder) billAlongUsualOrder() {
	if len(b.drafted) == 0 {
		return
	}
	visits := make([]triggerCrew, len(b.drafted))
	for i, visit := range b.drafted {
		visits[i] = triggerCrew{Trade: visit.trade, Days: crewVisitDays{entersOn: visit.entersOn, leavesOn: visit.leavesOn}}
	}
	lastWorkOn := b.drafted[len(b.drafted)-1].leavesOn
	for i := range b.milestones {
		m := &b.milestones[i]
		m.trigger.lastWorkOn = lastWorkOn
		if m.finishOn == "" {
			m.finishOn = lastWorkOn
		}
		if m.trigger.Open && m.trigger.Trigger.MetOn == "" {
			waiting := m.trigger.Trigger.Trade
			progress := tradeProgress(visits, func(trade string) bool { return domain.SameTrade(trade, waiting) })
			m.trigger.Trigger.ExpectedOn = expectedBillingDay(m.trigger, visits, progress)
		}
	}
}

func (b *cashGapBuilder) build() CaseCashGap {
	b.collect()
	b.explainLeftOut()
	plan := b.plan()
	lowest := plan.Lowest()
	b.blockWhenUndatedMatters(lowest)
	if len(b.gap.Missing) > 0 {
		b.gap.AtLeast = b.knownShortfall(lowest)
		b.gap.Items, b.gap.Opening = []CashFlowItem{}, 0
		return b.gap
	}
	b.gap.Lowest = &lowest
	b.gap.Suggestions = plan.Suggestions()
	last := b.window.today
	for _, item := range b.gap.Items {
		if on, err := time.Parse(time.DateOnly, item.On); err == nil && on.After(last) {
			last = on
		}
	}
	b.gap.Days = int(last.Sub(b.window.today).Hours()/24) + 1 + caseCashGapMargin
	return b.gap
}

func (b *cashGapBuilder) collect() {
	construction := slices.DeleteFunc(slices.Clone(b.receivables), func(r Receivable) bool { return r.Kind != MilestoneConstruction })
	items := slices.Concat(b.window.receivableItems(construction), b.window.milestoneItems(b.milestones, &b.flow), b.window.payableItems(b.payables))
	for _, c := range b.costs {
		if b.about.Unsigned != nil {
			c.input.Quote = domain.ProfitContract{Revenue: b.about.Unsigned.Total - b.about.Unsigned.Tax, Items: b.about.Unsigned.Items}
		}
		for _, outgoing := range domain.CaseOutgoingsOf(c.input) {
			items = append(items, b.tradePayments(c, outgoing).items(&b.flow)...)
		}
	}
	slices.SortStableFunc(items, func(a, b CashFlowItem) int {
		switch {
		case cashFlowItemLess(a, b):
			return -1
		case cashFlowItemLess(b, a):
			return 1
		}
		return 0
	})
	b.gap.Items = items
}

func (b *cashGapBuilder) tradePayments(c caseCosts, outgoing domain.TradeOutgoing) tradePayments {
	payments := tradePayments{window: b.window, caseID: c.caseID, caseName: c.Name, outgoing: outgoing, visits: b.visits,
		arrivals: b.arrivals[caseTrade{c.caseID, domain.TradeKey(outgoing.Trade)}]}
	if len(b.drafted) == 0 || len(payments.arrivals) > 0 {
		return payments
	}
	payments.visits = map[int64]payVisit{}
	maps.Copy(payments.visits, b.visits)
	for _, visit := range b.drafted {
		if slices.ContainsFunc(domain.SplitTrades(outgoing.Trade), func(part string) bool { return domain.SameTrade(part, visit.trade) }) {
			payments.visits[visit.id] = visit.payVisit
			payments.outgoing.Crews = append(slices.Clone(payments.outgoing.Crews), domain.CrewOutgoing{AssignmentID: visit.id, StillOpen: true})
		}
	}
	return payments
}

func (b *cashGapBuilder) explainLeftOut() {
	if len(b.milestones) == 0 {
		b.miss(CashGapNoInstallments, "", 0)
	}
	if !b.scheduled && b.about.StartOn == "" {
		b.miss(CashGapNoStart, "", 0)
	}
	for _, missing := range b.flow.MissingCosts {
		switch {
		case domain.TradeIsOwnFee(missing.Trade):
		case missing.MaterialsOnly:
			b.miss(CashGapNoMaterialCost, missing.Trade, 0)
		default:
			b.miss(CashGapNoCost, missing.Trade, 0)
		}
	}
	for _, undated := range b.flow.UndatedOut {
		switch {
		case undated.Reason == UndatedNoArrival:
			b.miss(CashGapNoArrival, undated.Trade, undated.Amount)
		case undated.Reason == UndatedVisitsOver:
			b.leaveOut(CashGapVisitsOver, undated.Trade, undated.Amount)
		case !b.scheduled && b.about.StartOn == "":
		case slices.ContainsFunc(domain.SplitTrades(undated.Trade), domain.TradeNeedsCrew):
			b.miss(CashGapNotScheduled, undated.Trade, undated.Amount)
		default:
			b.leaveOut(CashGapNoPayDay, undated.Trade, undated.Amount)
		}
	}
	for _, left := range b.flow.NotIncluded {
		name := b.milestoneNamed(left.MilestoneID)
		if left.Reason == NotIncludedNoDate {
			if b.scheduled || b.about.StartOn != "" {
				b.miss(CashGapNoBillingDay, name, left.Amount)
			}
			continue
		}
		b.leaveOut(CashGapRetention, name, left.Amount)
	}
	if len(b.gap.Missing) == 0 && b.about.Spent == 0 && !slices.ContainsFunc(b.gap.Items, func(item CashFlowItem) bool { return item.Direction == CashOut }) {
		b.miss(CashGapNoCost, "", 0)
	}
}

func (b *cashGapBuilder) milestoneNamed(id int64) string {
	for _, m := range b.milestones {
		if m.id == id {
			return m.name
		}
	}
	return ""
}

func (b *cashGapBuilder) miss(reason CashGapReason, name string, amount int64) {
	b.gap.Missing = addLeftOut(b.gap.Missing, reason, name, amount)
}

func (b *cashGapBuilder) leaveOut(reason CashGapReason, name string, amount int64) {
	b.gap.LeftOut = addLeftOut(b.gap.LeftOut, reason, name, amount)
}

func addLeftOut(list []CashGapLeftOut, reason CashGapReason, name string, amount int64) []CashGapLeftOut {
	index := slices.IndexFunc(list, func(left CashGapLeftOut) bool { return left.Reason == reason })
	if index < 0 {
		list = append(list, CashGapLeftOut{Reason: reason, Names: []string{}})
		index = len(list) - 1
	}
	list[index].Amount += amount
	if name != "" {
		list[index].Names = append(list[index].Names, name)
	}
	return list
}

func (left CashGapLeftOut) unpaidWork() bool {
	return left.Reason == CashGapVisitsOver || left.Reason == CashGapNoPayDay
}

func (b *cashGapBuilder) blockWhenUndatedMatters(lowest domain.CashLow) {
	var undated int64
	for _, left := range b.gap.LeftOut {
		if left.unpaidWork() {
			undated += left.Amount
		}
	}
	if lowest.Amount < 0 || undated <= lowest.Amount {
		return
	}
	for _, left := range b.gap.LeftOut {
		if left.unpaidWork() {
			b.gap.Missing = append(b.gap.Missing, left)
		}
	}
	b.gap.LeftOut = slices.DeleteFunc(b.gap.LeftOut, CashGapLeftOut.unpaidWork)
}

func (b *cashGapBuilder) knownShortfall(lowest domain.CashLow) int64 {
	unknownIncome := slices.ContainsFunc(b.gap.Missing, func(left CashGapLeftOut) bool {
		return left.Reason == CashGapNoStart || left.Reason == CashGapNoBillingDay || left.Reason == CashGapNoInstallments
	})
	if unknownIncome || lowest.Amount >= 0 {
		return 0
	}
	return -lowest.Amount / roughAmount * roughAmount
}

func (b *cashGapBuilder) plan() domain.CashGapPlan {
	plan := domain.CashGapPlan{Today: b.gap.Today, Opening: b.gap.Opening, Scheduled: b.scheduled, Trades: b.gapTrades()}
	receipts := map[int64]CashFlowItem{}
	for _, item := range b.gap.Items {
		if item.Direction == CashOut {
			plan.Payments = append(plan.Payments, domain.CashMove{On: item.On, Amount: -item.Amount})
			continue
		}
		receipts[item.MilestoneID] = item
	}
	for _, m := range b.milestones {
		receipt, dated := receipts[m.id]
		installment := domain.GapInstallment{ID: m.id, Terms: m.terms, Waits: m.trigger.Trigger.Kind, Receives: receipt.Amount, BillOn: receipt.OriginalOn, ReceiveOn: receipt.On,
			Open: dated && !m.billed && !m.isRetention()}
		if installment.Waits == domain.BillingTriggerTradeDone {
			installment.WaitsFor = m.trigger.Trigger.Trade
		}
		plan.Billing = plan.Billing || m.billed
		plan.Installments = append(plan.Installments, installment)
	}
	return plan
}

func (b *cashGapBuilder) gapTrades() []domain.GapTrade {
	trades := []domain.GapTrade{}
	for _, visit := range b.drafted {
		trades = append(trades, domain.GapTrade{Trade: visit.trade, EntersOn: visit.entersOn, LeavesOn: visit.leavesOn})
	}
	for _, visit := range b.visits {
		if !visit.calledOff {
			trades = append(trades, domain.GapTrade{Trade: visit.trade, EntersOn: visit.entersOn, LeavesOn: visit.finishedOn()})
		}
	}
	slices.SortFunc(trades, func(a, b domain.GapTrade) int {
		return cmp.Or(cmp.Compare(a.EntersOn, b.EntersOn), cmp.Compare(a.Trade, b.Trade))
	})
	return trades
}
