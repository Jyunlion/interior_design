package store

import (
	"context"
	"fmt"
	"slices"
	"sort"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	DefaultCashFlowDays = 60
	minCashFlowDays     = 14
	maxCashFlowDays     = 183
)

type CashFlowDirection string

const (
	CashIn  CashFlowDirection = "in"
	CashOut CashFlowDirection = "out"
)

type CashFlowKind string

const (
	CashFlowReceivable CashFlowKind = "receivable"
	CashFlowRetention  CashFlowKind = "retention"
	CashFlowMilestone  CashFlowKind = "milestone"
	CashFlowReady      CashFlowKind = "billing_ready"
	CashFlowPayable    CashFlowKind = "payable"
	CashFlowCrewClaim  CashFlowKind = "crew_claim"
	CashFlowCrewAgreed CashFlowKind = "crew_agreed"
	CashFlowCrew       CashFlowKind = "crew"
	CashFlowMaterial   CashFlowKind = "material"
	CashFlowDeposit    CashFlowKind = "deposit"
	CashFlowRefund     CashFlowKind = "client_refund"
	CashFlowStudioCost CashFlowKind = "studio_cost"
	CashFlowAdvance    CashFlowKind = "advance"
	CashFlowArchived   CashFlowKind = "archived_case"
)

type NotIncludedReason string

const (
	NotIncludedAfterWindow      NotIncludedReason = "after_window"
	NotIncludedNoDate           NotIncludedReason = "no_date"
	NotIncludedNotBilled        NotIncludedReason = "not_billed"
	NotIncludedNotAccepted      NotIncludedReason = "not_accepted"
	NotIncludedNoWarrantyMonths NotIncludedReason = "no_warranty_months"
	NotIncludedArchived         NotIncludedReason = "archived"
)

type NotIncludedAmount struct {
	Direction    CashFlowDirection `json:"direction"`
	Kind         CashFlowKind      `json:"kind"`
	Reason       NotIncludedReason `json:"reason"`
	On           string            `json:"on,omitempty"`
	CaseID       int64             `json:"caseId"`
	CaseName     string            `json:"caseName"`
	Label        string            `json:"label"`
	Amount       int64             `json:"amount"`
	MilestoneID  int64             `json:"milestoneId,omitempty"`
	StudioCostID int64             `json:"studioCostId,omitempty"`
}

type CashFlowItem struct {
	On         string            `json:"on"`
	OriginalOn string            `json:"originalOn"`
	Direction  CashFlowDirection `json:"direction"`
	Kind       CashFlowKind      `json:"kind"`
	Estimated  bool              `json:"estimated"`
	Overdue    bool              `json:"overdue"`
	CaseID     int64             `json:"caseId"`
	CaseName   string            `json:"caseName"`
	Label      string            `json:"label"`
	Amount     int64             `json:"amount"`

	ExpectedPay bool `json:"expectedPay"`

	MilestoneID int64 `json:"milestoneId,omitempty"`

	LongOverdueDays int `json:"longOverdueDays,omitempty"`

	StudioCostID int64 `json:"studioCostId,omitempty"`

	PayAt       domain.CrewPayMoment `json:"payAt,omitempty"`
	PaymentNote string               `json:"paymentNote,omitempty"`
}

type CashFlowTotals struct {
	ConfirmedIn  int64 `json:"confirmedIn"`
	EstimatedIn  int64 `json:"estimatedIn"`
	ConfirmedOut int64 `json:"confirmedOut"`
	EstimatedOut int64 `json:"estimatedOut"`
}

type CashFlowWeek struct {
	Start string         `json:"start"`
	End   string         `json:"end"`
	Items []CashFlowItem `json:"items"`
	CashFlowTotals
}

type CashFlow struct {
	Today       string              `json:"today"`
	Until       string              `json:"until"`
	Days        int                 `json:"days"`
	Weeks       []CashFlowWeek      `json:"weeks"`
	NotIncluded []NotIncludedAmount `json:"notIncluded"`
	CashFlowTotals

	Balance *CashBalance `json:"balance"`

	StudioCostCount   int   `json:"studioCostCount"`
	StudioCostMonthly int64 `json:"studioCostMonthly"`

	UndatedOut   []UndatedOutgoing `json:"undatedOut"`
	MissingCosts []MissingCost     `json:"missingCosts"`
}

type cashFlowWindow struct {
	today time.Time
	until time.Time
}

func (w cashFlowWindow) notBeforeToday(day time.Time) time.Time {
	if day.Before(w.today) {
		return w.today
	}
	return day
}

func (w cashFlowWindow) split(items []CashFlowItem) (within []CashFlowItem, later []NotIncludedAmount) {
	sort.SliceStable(items, func(i, j int) bool { return cashFlowItemLess(items[i], items[j]) })
	until := dateString(w.until)
	for _, item := range items {
		if item.On <= until {
			within = append(within, item)
			continue
		}
		later = append(later, NotIncludedAmount{
			Direction: item.Direction, Kind: item.Kind, Reason: NotIncludedAfterWindow, On: item.On, CaseID: item.CaseID, CaseName: item.CaseName,
			Label: item.Label, Amount: item.Amount, MilestoneID: item.MilestoneID, StudioCostID: item.StudioCostID,
		})
	}
	return within, later
}

func (w cashFlowWindow) placeReceipt(due time.Time, item CashFlowItem) CashFlowItem {
	item.Direction, item.OriginalOn = CashIn, dateString(due)
	if days := domain.LongOverdueDays(due, w.today); days > 0 {
		item.LongOverdueDays, item.Estimated = days, true
		due = w.today.AddDate(0, 0, domain.LongOverdueReceiptInDays)
	}
	item.On = dateString(w.notBeforeToday(due))
	return item
}

func (s *Store) CashFlow(ctx context.Context, days int) (CashFlow, error) {
	if days < minCashFlowDays || days > maxCashFlowDays {
		return CashFlow{}, fmt.Errorf("%w: cash flow days must be between 14 and 183", ErrInvalid)
	}
	now := s.Now()
	today := calendarDate(now.In(domain.Taipei))
	window := cashFlowWindow{today: today, until: today.AddDate(0, 0, days-1)}
	flow := CashFlow{Today: dateString(window.today), Until: dateString(window.until), Days: days, NotIncluded: []NotIncludedAmount{}, UndatedOut: []UndatedOutgoing{}, MissingCosts: []MissingCost{}}

	collectors := []func(context.Context, time.Time, cashFlowWindow, *CashFlow) ([]CashFlowItem, error){
		s.cashFlowReceivables, s.cashFlowRetention, s.cashFlowMilestoneEstimates, s.cashFlowPayables, s.cashFlowOutgoings,
		s.cashFlowDeposits, s.cashFlowRefunds, s.cashFlowAdvances,
	}
	collected := make([][]CashFlowItem, len(collectors))
	partials := make([]CashFlow, len(collectors))
	steps := make([]func(context.Context) error, len(collectors), len(collectors)+2)
	for i, collect := range collectors {
		steps[i] = readInto(&collected[i], func(ctx context.Context) ([]CashFlowItem, error) { return collect(ctx, now, window, &partials[i]) })
	}
	var ledger *cashLedger
	var studioCosts plannedStudioCosts
	steps = append(steps, readInto(&ledger, s.cashLedger), readInto(&studioCosts, s.plannedStudioCosts))
	if err := s.Together(ctx, steps...); err != nil {
		return CashFlow{}, err
	}
	balance, err := ledger.balance(studioCosts, flow.Today)
	if err != nil {
		return CashFlow{}, err
	}
	flow.Balance = balance
	flow.StudioCostCount, flow.StudioCostMonthly = len(studioCosts), studioCosts.monthlyTotal(today)
	items, later := window.split(append(slices.Concat(collected...), studioCosts.cashFlowItems(window)...))
	flow.NotIncluded = append(flow.NotIncluded, later...)
	for _, partial := range partials {
		flow.NotIncluded = append(flow.NotIncluded, partial.NotIncluded...)
		flow.UndatedOut = append(flow.UndatedOut, partial.UndatedOut...)
		flow.MissingCosts = append(flow.MissingCosts, partial.MissingCosts...)
	}
	flow.Weeks = bucketCashFlow(window, items)
	for _, week := range flow.Weeks {
		flow.add(week.CashFlowTotals)
	}
	return flow, nil
}

func (t *CashFlowTotals) add(other CashFlowTotals) {
	t.ConfirmedIn += other.ConfirmedIn
	t.EstimatedIn += other.EstimatedIn
	t.ConfirmedOut += other.ConfirmedOut
	t.EstimatedOut += other.EstimatedOut
}

func (t *CashFlowTotals) addItem(item CashFlowItem) {
	switch {
	case item.Direction == CashIn && item.Estimated:
		t.EstimatedIn += item.Amount
	case item.Direction == CashIn:
		t.ConfirmedIn += item.Amount
	case item.Estimated:
		t.EstimatedOut += item.Amount
	default:
		t.ConfirmedOut += item.Amount
	}
}

func bucketCashFlow(window cashFlowWindow, items []CashFlowItem) []CashFlowWeek {
	weeks := []CashFlowWeek{}
	index := map[string]int{}
	for start := domain.WeekStart(window.today); !start.After(window.until); start = start.AddDate(0, 0, 7) {
		index[dateString(start)] = len(weeks)
		weeks = append(weeks, CashFlowWeek{Start: dateString(start), End: dateString(start.AddDate(0, 0, 6)), Items: []CashFlowItem{}})
	}
	for _, item := range items {
		on, err := time.Parse(time.DateOnly, item.On)
		if err != nil {
			continue
		}
		position, ok := index[dateString(domain.WeekStart(on))]
		if !ok {
			continue
		}
		weeks[position].Items = append(weeks[position].Items, item)
		weeks[position].addItem(item)
	}
	return weeks
}

func cashFlowItemLess(a, b CashFlowItem) bool {
	if a.On != b.On {
		return a.On < b.On
	}
	if a.Direction != b.Direction {
		return a.Direction == CashIn
	}
	if a.Estimated != b.Estimated {
		return !a.Estimated
	}
	if a.CaseName != b.CaseName {
		return a.CaseName < b.CaseName
	}
	return a.Label < b.Label
}

func calendarDate(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

func dateString(t time.Time) string {
	return t.Format(time.DateOnly)
}

func (s *Store) cashFlowReceivables(ctx context.Context, now time.Time, window cashFlowWindow, _ *CashFlow) ([]CashFlowItem, error) {
	receivables, err := s.listReceivables(ctx, everyRealCase, now)
	return window.receivableItems(receivables), err
}

func (w cashFlowWindow) receivableItems(receivables []Receivable) []CashFlowItem {
	items := []CashFlowItem{}
	for _, r := range receivables {
		due, err := time.Parse(time.DateOnly, r.DueOn)
		if err != nil {
			continue
		}
		items = append(items, w.placeReceipt(due, CashFlowItem{
			Kind: CashFlowReceivable, Overdue: r.Status == domain.PaymentOverdue, CaseID: r.CaseID, CaseName: r.CaseName, Label: r.Name, Amount: r.Amount, MilestoneID: r.MilestoneID,
		}))
	}
	return items
}

func (s *Store) cashFlowRetention(ctx context.Context, _ time.Time, window cashFlowWindow, _ *CashFlow) ([]CashFlowItem, error) {
	pending, err := s.listPendingRetention(ctx, everyRealCase)
	if err != nil {
		return nil, err
	}
	items := []CashFlowItem{}
	for _, r := range pending {
		due, err := time.Parse(time.DateOnly, r.DueOn)
		if err != nil {
			continue
		}
		items = append(items, window.placeReceipt(due, CashFlowItem{
			Kind: CashFlowRetention, CaseID: r.CaseID, CaseName: r.CaseName, Label: r.Name, Amount: r.Amount, MilestoneID: r.MilestoneID,
		}))
	}
	return items, nil
}

type plannedMilestone struct {
	id              int64
	caseID          int64
	caseName        string
	name            string
	label           string
	amount          int64
	kind            MilestoneKind
	billed          bool
	retentionMonths int
	startOn         string
	finishOn        string
	accepted        bool
	archived        bool
	unpaid          int64
	terms           domain.InstallmentTerms
	trigger         triggeredMilestone
}

func (m plannedMilestone) ready() bool {
	return m.trigger.Trigger.Ready
}

func (m plannedMilestone) isRetention() bool {
	return domain.RetentionLikeMilestone(m.name, m.retentionMonths)
}

func (s *Store) cashFlowMilestoneEstimates(ctx context.Context, _ time.Time, window cashFlowWindow, flow *CashFlow) ([]CashFlowItem, error) {
	byCase, order, err := s.planMilestones(ctx, everyRealCase)
	if err != nil {
		return nil, err
	}
	open, err := s.openTriggeredMilestones(ctx)
	if err != nil {
		return nil, err
	}
	triggers := make(MilestoneTriggers, len(open))
	for _, entry := range open {
		triggers[entry.ID] = entry
	}
	items := []CashFlowItem{}
	for _, caseID := range order {
		if byCase[caseID][0].archived {
			flow.leaveOutArchived(byCase[caseID])
			continue
		}
		for i := range byCase[caseID] {
			byCase[caseID][i].trigger = triggers[byCase[caseID][i].id]
		}
		items = append(items, window.milestoneItems(byCase[caseID], flow)...)
	}
	return items, nil
}

func (w cashFlowWindow) milestoneItems(milestones []plannedMilestone, flow *CashFlow) []CashFlowItem {
	items := []CashFlowItem{}
	var plan []plannedMilestone
	for _, m := range milestones {
		switch {
		case m.ready():
			items = append(items, readyMilestoneReceipt(m, w))
			if m.kind == MilestoneConstruction && !m.isRetention() {
				plan = append(plan, m)
			}
		case m.kind == MilestoneConstruction && !m.isRetention():
			plan = append(plan, m)
		case m.billed:
		case m.kind != MilestoneConstruction:
			flow.leaveOut(m, NotIncludedNotBilled)
		case m.retentionMonths == 0:
			flow.leaveOut(m, NotIncludedNoWarrantyMonths)
		case !m.accepted:
			flow.leaveOut(m, NotIncludedNotAccepted)
		}
	}
	return append(items, estimateMilestoneReceipts(plan, w, flow)...)
}

func (f *CashFlow) leaveOut(m plannedMilestone, reason NotIncludedReason) {
	if m.amount == 0 {
		return
	}
	f.NotIncluded = append(f.NotIncluded, NotIncludedAmount{
		Direction: CashIn, Kind: CashFlowMilestone, Reason: reason, CaseID: m.caseID, CaseName: m.caseName, Label: m.label, Amount: m.amount, MilestoneID: m.id,
	})
}

func (f *CashFlow) leaveOutArchived(installments []plannedMilestone) {
	left := NotIncludedAmount{Direction: CashIn, Kind: CashFlowArchived, Reason: NotIncludedArchived, CaseID: installments[0].caseID, CaseName: installments[0].caseName}
	count := 0
	for _, m := range installments {
		if m.unpaid != 0 {
			left.Amount += m.unpaid
			count++
		}
	}
	if left.Amount != 0 {
		left.Label = fmt.Sprintf("%d 期還沒收", count)
		f.NotIncluded = append(f.NotIncluded, left)
	}
}

func readyMilestoneReceipt(m plannedMilestone, window cashFlowWindow) CashFlowItem {
	on := window.today.AddDate(0, 0, domain.PaymentDueDays)
	return CashFlowItem{
		On: dateString(on), OriginalOn: m.trigger.Trigger.MetOn, Direction: CashIn, Kind: CashFlowReady, Estimated: true,
		CaseID: m.caseID, CaseName: m.caseName, Label: m.label, Amount: m.amount, MilestoneID: m.id,
	}
}

func estimateMilestoneReceipts(plan []plannedMilestone, window cashFlowWindow, flow *CashFlow) []CashFlowItem {
	if len(plan) == 0 {
		return nil
	}
	installments := make([]domain.PlannedInstallment, len(plan))
	for i, m := range plan {
		installments[i] = m.trigger.planned()
	}
	estimates := domain.EstimateBillingDays(installments, plan[0].startOn, plan[0].finishOn)
	items := []CashFlowItem{}
	for i, m := range plan {
		if m.billed || m.ready() {
			continue
		}
		original, err := time.Parse(time.DateOnly, estimates[i].On)
		if err != nil {
			flow.leaveOut(m, NotIncludedNoDate)
			continue
		}
		on := window.notBeforeToday(original).AddDate(0, 0, domain.PaymentDueDays)
		items = append(items, CashFlowItem{
			On: dateString(on), OriginalOn: estimates[i].On, Direction: CashIn, Kind: CashFlowMilestone, Estimated: true,
			CaseID: m.caseID, CaseName: m.caseName, Label: m.label, Amount: m.amount, MilestoneID: m.id,
		})
	}
	return items
}

func (s *Store) planMilestones(ctx context.Context, scope caseScope) (map[int64][]plannedMilestone, []int64, error) {
	filter, args := scope.filter("m.case_id")
	rows, err := s.db.QueryContext(ctx,
		`SELECT m.id, c.id, c.name, m.name, `+installmentLabel+`, m.amount, m.kind, m.requested_at IS NOT NULL OR m.paid_at IS NOT NULL, m.retention_months, c.start_on, c.finish_on, c.accepted_at IS NOT NULL,
		   c.archived_at IS NOT NULL, CASE WHEN m.paid_at IS NULL THEN m.amount - m.paid_amount ELSE 0 END, m.percent_milli, m.trigger_kind, m.trigger_trade
		 FROM payment_milestones m JOIN cases c ON c.id = m.case_id
		 WHERE (c.archived_at IS NULL OR m.paid_at IS NULL) AND `+filter+`
		 ORDER BY c.id, m.position, m.id`, args...)
	if err != nil {
		return nil, nil, fmt.Errorf("list planned milestones: %w", err)
	}
	defer func() { _ = rows.Close() }()
	byCase := map[int64][]plannedMilestone{}
	order := []int64{}
	for rows.Next() {
		var m plannedMilestone
		if err := rows.Scan(&m.id, &m.caseID, &m.caseName, &m.name, &m.label, &m.amount, &m.kind, &m.billed, &m.retentionMonths, &m.startOn, &m.finishOn, &m.accepted, &m.archived, &m.unpaid,
			&m.terms.PercentMilli, &m.terms.Kind, &m.terms.Trade); err != nil {
			return nil, nil, fmt.Errorf("scan planned milestone: %w", err)
		}
		m.terms.Name, m.terms.Amount = m.name, m.amount
		if _, seen := byCase[m.caseID]; !seen {
			order = append(order, m.caseID)
		}
		byCase[m.caseID] = append(byCase[m.caseID], m)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, fmt.Errorf("iterate planned milestones: %w", err)
	}
	return byCase, order, nil
}

func (s *Store) cashFlowPayables(ctx context.Context, _ time.Time, window cashFlowWindow, _ *CashFlow) ([]CashFlowItem, error) {
	payables, err := s.listPayables(ctx)
	return window.payableItems(payables), err
}

func (w cashFlowWindow) payableItems(payables []Payable) []CashFlowItem {
	items := []CashFlowItem{}
	for _, p := range payables {
		originalOn := p.SpentOn
		if p.ExpectedPayOn != "" {
			originalOn = p.ExpectedPayOn
		}
		original, err := time.Parse(time.DateOnly, originalOn)
		if err != nil {
			continue
		}
		on := w.notBeforeToday(original)
		label := p.Payee
		if p.Trade != "" {
			label = p.Payee + "・" + p.Trade
		}
		expectedPay := p.ExpectedPayOn != ""
		items = append(items, CashFlowItem{
			On: dateString(on), OriginalOn: originalOn, Direction: CashOut, Kind: CashFlowPayable,
			Overdue: expectedPay && original.Before(w.today), ExpectedPay: expectedPay,
			CaseID: p.CaseID, CaseName: p.CaseName, Label: label, Amount: p.Amount,
		})
	}
	return items
}

func (s *Store) cashFlowDeposits(ctx context.Context, _ time.Time, window cashFlowWindow, flow *CashFlow) ([]CashFlowItem, error) {
	due, err := s.listDepositsDue(ctx, false)
	if err != nil {
		return nil, err
	}
	items := []CashFlowItem{}
	for _, d := range due {
		label := "押金退還・" + d.Payee
		expected, err := time.Parse(time.DateOnly, d.ExpectedRefundOn)
		if err != nil {
			flow.NotIncluded = append(flow.NotIncluded, NotIncludedAmount{
				Direction: CashIn, Kind: CashFlowDeposit, Reason: NotIncludedNoDate, CaseID: d.CaseID, CaseName: d.CaseName, Label: label, Amount: d.Amount,
			})
			continue
		}
		items = append(items, window.placeReceipt(expected, CashFlowItem{
			Kind: CashFlowDeposit, Overdue: d.Overdue, CaseID: d.CaseID, CaseName: d.CaseName, Label: label, Amount: d.Amount,
		}))
	}
	return items, nil
}

func (s *Store) cashFlowRefunds(ctx context.Context, _ time.Time, window cashFlowWindow, _ *CashFlow) ([]CashFlowItem, error) {
	open, err := s.openOverpayments(ctx, true)
	if err != nil {
		return nil, err
	}
	today := dateString(window.today)
	items := make([]CashFlowItem, 0, len(open))
	for _, o := range open {
		items = append(items, CashFlowItem{
			On: today, OriginalOn: today, Direction: CashOut, Kind: CashFlowRefund,
			CaseID: o.CaseID, CaseName: o.CaseName, Label: "待退業主溢收", Amount: o.Amount,
		})
	}
	return items, nil
}

func (s *Store) cashFlowAdvances(ctx context.Context, _ time.Time, _ cashFlowWindow, flow *CashFlow) ([]CashFlowItem, error) {
	advances, err := s.listUnbilledAdvances(ctx)
	if err != nil {
		return nil, err
	}
	for _, advance := range advances {
		flow.NotIncluded = append(flow.NotIncluded, NotIncludedAmount{
			Direction: CashIn, Kind: CashFlowAdvance, Reason: NotIncludedNotBilled, CaseID: advance.CaseID, CaseName: advance.CaseName, Label: "代墊款", Amount: advance.Amount,
		})
	}
	return nil, nil
}
