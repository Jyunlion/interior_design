package store

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	DefaultCashFlowDays = 60
	minCashFlowDays     = 14
	maxCashFlowDays     = 120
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
	CashFlowCrew       CashFlowKind = "crew"
	CashFlowDeposit    CashFlowKind = "deposit"
	CashFlowRefund     CashFlowKind = "client_refund"
)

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
	Today             string         `json:"today"`
	Until             string         `json:"until"`
	Days              int            `json:"days"`
	Weeks             []CashFlowWeek `json:"weeks"`
	UnscheduledCount  int            `json:"unscheduledCount"`
	UnscheduledAmount int64          `json:"unscheduledAmount"`
	UncostedCrews     int            `json:"uncostedCrews"`
	CashFlowTotals
}

type cashFlowWindow struct {
	today time.Time
	until time.Time
}

func (w cashFlowWindow) place(original time.Time) (time.Time, bool) {
	on := original
	if on.Before(w.today) {
		on = w.today
	}
	return on, !on.After(w.until)
}

func (s *Store) CashFlow(ctx context.Context, days int) (CashFlow, error) {
	if days < minCashFlowDays || days > maxCashFlowDays {
		return CashFlow{}, fmt.Errorf("%w: cash flow days must be between 14 and 120", ErrInvalid)
	}
	now := s.Now()
	today := calendarDate(now.In(domain.Taipei))
	window := cashFlowWindow{today: today, until: today.AddDate(0, 0, days-1)}
	flow := CashFlow{Today: dateString(window.today), Until: dateString(window.until), Days: days}

	collectors := []func(context.Context, time.Time, cashFlowWindow, *CashFlow) ([]CashFlowItem, error){
		s.cashFlowReceivables, s.cashFlowRetention, s.cashFlowMilestoneEstimates, s.cashFlowPayables, s.cashFlowCrewEstimates,
		s.cashFlowDeposits, s.cashFlowRefunds,
	}
	collected := make([][]CashFlowItem, len(collectors))
	partials := make([]CashFlow, len(collectors))
	steps := make([]func(context.Context) error, len(collectors))
	for i, collect := range collectors {
		steps[i] = readInto(&collected[i], func(ctx context.Context) ([]CashFlowItem, error) { return collect(ctx, now, window, &partials[i]) })
	}
	if err := s.Together(ctx, steps...); err != nil {
		return CashFlow{}, err
	}
	for _, partial := range partials {
		flow.UnscheduledCount += partial.UnscheduledCount
		flow.UnscheduledAmount += partial.UnscheduledAmount
		flow.UncostedCrews += partial.UncostedCrews
	}
	items := slices.Concat(collected...)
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
	sort.SliceStable(items, func(i, j int) bool { return cashFlowItemLess(items[i], items[j]) })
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
	receivables, err := s.listReceivables(ctx, everyCase, now)
	if err != nil {
		return nil, err
	}
	items := []CashFlowItem{}
	for _, r := range receivables {
		due, err := time.Parse(time.DateOnly, r.DueOn)
		if err != nil {
			continue
		}
		on, ok := window.place(due)
		if !ok {
			continue
		}
		items = append(items, CashFlowItem{
			On: dateString(on), OriginalOn: r.DueOn, Direction: CashIn, Kind: CashFlowReceivable,
			Overdue: r.Status == domain.PaymentOverdue, CaseID: r.CaseID, CaseName: r.CaseName, Label: r.Name, Amount: r.Amount,
		})
	}
	return items, nil
}

func (s *Store) cashFlowRetention(ctx context.Context, _ time.Time, window cashFlowWindow, _ *CashFlow) ([]CashFlowItem, error) {
	pending, err := s.listPendingRetention(ctx, everyCase)
	if err != nil {
		return nil, err
	}
	items := []CashFlowItem{}
	for _, r := range pending {
		due, err := time.Parse(time.DateOnly, r.DueOn)
		if err != nil {
			continue
		}
		on, ok := window.place(due)
		if !ok {
			continue
		}
		items = append(items, CashFlowItem{
			On: dateString(on), OriginalOn: r.DueOn, Direction: CashIn, Kind: CashFlowRetention,
			CaseID: r.CaseID, CaseName: r.CaseName, Label: r.Name, Amount: r.Amount,
		})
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
	trigger         MilestoneTrigger
}

func (m plannedMilestone) ready() bool {
	return m.trigger.Ready
}

func (m plannedMilestone) isRetention() bool {
	return domain.RetentionLikeMilestone(m.name, m.retentionMonths)
}

func (s *Store) cashFlowMilestoneEstimates(ctx context.Context, _ time.Time, window cashFlowWindow, flow *CashFlow) ([]CashFlowItem, error) {
	byCase, order, err := s.planMilestones(ctx)
	if err != nil {
		return nil, err
	}
	open, err := s.openTriggeredMilestones(ctx)
	if err != nil {
		return nil, err
	}
	triggers := make(map[int64]MilestoneTrigger, len(open))
	for _, entry := range open {
		triggers[entry.ID] = entry.Trigger
	}
	items := []CashFlowItem{}
	for _, caseID := range order {
		var plan []plannedMilestone
		for _, m := range byCase[caseID] {
			m.trigger = triggers[m.id]
			switch {
			case m.ready():
				items = append(items, readyMilestoneReceipt(m, window))
				if m.kind == MilestoneConstruction && !m.isRetention() {
					plan = append(plan, m)
				}
			case m.kind == MilestoneConstruction && !m.isRetention():
				plan = append(plan, m)
			case m.kind != MilestoneConstruction && !m.billed:
				flow.UnscheduledCount++
				flow.UnscheduledAmount += m.amount
			}
		}
		items = append(items, estimateMilestoneReceipts(plan, window, flow)...)
	}
	return items, nil
}

func readyMilestoneReceipt(m plannedMilestone, window cashFlowWindow) CashFlowItem {
	on := window.today.AddDate(0, 0, domain.PaymentDueDays)
	return CashFlowItem{
		On: dateString(on), OriginalOn: m.trigger.MetOn, Direction: CashIn, Kind: CashFlowReady, Estimated: true,
		CaseID: m.caseID, CaseName: m.caseName, Label: m.label, Amount: m.amount,
	}
}

func estimateMilestoneReceipts(plan []plannedMilestone, window cashFlowWindow, flow *CashFlow) []CashFlowItem {
	if len(plan) == 0 {
		return nil
	}
	installments := make([]domain.PlannedInstallment, len(plan))
	for i, m := range plan {
		installments[i] = domain.PlannedInstallment{Trigger: m.trigger.Kind, ScheduledOn: m.trigger.ExpectedOn}
	}
	estimates := domain.EstimateBillingDays(installments, plan[0].startOn, plan[0].finishOn)
	items := []CashFlowItem{}
	for i, m := range plan {
		if m.billed || m.ready() {
			continue
		}
		original, err := time.Parse(time.DateOnly, estimates[i].On)
		if err != nil {
			flow.UnscheduledCount++
			flow.UnscheduledAmount += m.amount
			continue
		}
		requestOn, _ := window.place(original)
		on, ok := window.place(requestOn.AddDate(0, 0, domain.PaymentDueDays))
		if !ok {
			continue
		}
		items = append(items, CashFlowItem{
			On: dateString(on), OriginalOn: estimates[i].On, Direction: CashIn, Kind: CashFlowMilestone, Estimated: true,
			CaseID: m.caseID, CaseName: m.caseName, Label: m.label, Amount: m.amount,
		})
	}
	return items
}

func (s *Store) planMilestones(ctx context.Context) (map[int64][]plannedMilestone, []int64, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT m.id, c.id, c.name, m.name, `+installmentLabel+`, m.amount, m.kind, m.requested_at IS NOT NULL OR m.paid_at IS NOT NULL, m.retention_months, c.start_on, c.finish_on
		 FROM payment_milestones m JOIN cases c ON c.id = m.case_id
		 WHERE c.archived_at IS NULL
		 ORDER BY c.id, m.position, m.id`)
	if err != nil {
		return nil, nil, fmt.Errorf("list planned milestones: %w", err)
	}
	defer func() { _ = rows.Close() }()
	byCase := map[int64][]plannedMilestone{}
	order := []int64{}
	for rows.Next() {
		var m plannedMilestone
		if err := rows.Scan(&m.id, &m.caseID, &m.caseName, &m.name, &m.label, &m.amount, &m.kind, &m.billed, &m.retentionMonths, &m.startOn, &m.finishOn); err != nil {
			return nil, nil, fmt.Errorf("scan planned milestone: %w", err)
		}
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
	if err != nil {
		return nil, err
	}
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
		on, ok := window.place(original)
		if !ok {
			continue
		}
		label := p.Payee
		if p.Trade != "" {
			label = p.Payee + "・" + p.Trade
		}
		expectedPay := p.ExpectedPayOn != ""
		items = append(items, CashFlowItem{
			On: dateString(on), OriginalOn: originalOn, Direction: CashOut, Kind: CashFlowPayable,
			Overdue: expectedPay && original.Before(window.today), ExpectedPay: expectedPay,
			CaseID: p.CaseID, CaseName: p.CaseName, Label: label, Amount: p.Amount,
		})
	}
	return items, nil
}

type caseTrade struct {
	caseID int64
	trade  string
}

type upcomingCrew struct {
	caseName string
	trade    string
	crewName string
	startsOn time.Time
	endsOn   time.Time
}

func (s *Store) cashFlowCrewEstimates(ctx context.Context, _ time.Time, window cashFlowWindow, flow *CashFlow) ([]CashFlowItem, error) {
	var crews map[caseTrade][]upcomingCrew
	var order []caseTrade
	var costs, spent map[caseTrade]int64
	err := s.concurrentlyUpTo(ctx, maxFollowUpReadsAtOnce,
		func(ctx context.Context) (err error) {
			crews, order, err = s.upcomingCrews(ctx, window.today)
			return err
		},
		readInto(&costs, s.estimatedCostByTrade),
		readInto(&spent, s.spentByTrade))
	if err != nil {
		return nil, err
	}
	items := []CashFlowItem{}
	for _, key := range order {
		assigned := crews[key]
		cost, costed := costs[key]
		if !costed {
			for _, crew := range assigned {
				if !crew.endsOn.After(window.until) {
					flow.UncostedCrews++
				}
			}
			continue
		}
		remaining := cost - spent[key]
		if remaining <= 0 {
			continue
		}
		items = append(items, crewPayouts(key, assigned, remaining, window)...)
	}
	return items, nil
}

func crewPayouts(key caseTrade, assigned []upcomingCrew, remaining int64, window cashFlowWindow) []CashFlowItem {
	weights := make([]int64, len(assigned))
	for i, crew := range assigned {
		weights[i] = int64(crew.endsOn.Sub(crew.startsOn).Hours()/24) + 1
	}
	shares := domain.SplitByWeights(remaining, weights)
	items := []CashFlowItem{}
	for i, crew := range assigned {
		if shares[i] <= 0 || crew.endsOn.After(window.until) {
			continue
		}
		label := crew.trade
		if crew.crewName != "" {
			label = crew.trade + "・" + crew.crewName
		}
		items = append(items, CashFlowItem{
			On: dateString(crew.endsOn), OriginalOn: dateString(crew.endsOn), Direction: CashOut, Kind: CashFlowCrew, Estimated: true,
			CaseID: key.caseID, CaseName: crew.caseName, Label: label, Amount: shares[i],
		})
	}
	return items
}

func (s *Store) upcomingCrews(ctx context.Context, today time.Time) (map[caseTrade][]upcomingCrew, []caseTrade, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT a.case_id, c.name, a.trade, a.crew_name, a.starts_on, a.ends_on
		 FROM crew_assignments a JOIN cases c ON c.id = a.case_id
		 WHERE c.archived_at IS NULL AND a.ends_on >= ?
		 ORDER BY a.case_id, a.ends_on, a.starts_on, a.id`, dateString(today))
	if err != nil {
		return nil, nil, fmt.Errorf("list upcoming crews: %w", err)
	}
	defer func() { _ = rows.Close() }()
	crews := map[caseTrade][]upcomingCrew{}
	order := []caseTrade{}
	for rows.Next() {
		var key caseTrade
		var crew upcomingCrew
		var startsOn, endsOn string
		if err := rows.Scan(&key.caseID, &crew.caseName, &crew.trade, &crew.crewName, &startsOn, &endsOn); err != nil {
			return nil, nil, fmt.Errorf("scan upcoming crew: %w", err)
		}
		var startErr, endErr error
		crew.startsOn, startErr = time.Parse(time.DateOnly, startsOn)
		crew.endsOn, endErr = time.Parse(time.DateOnly, endsOn)
		if startErr != nil || endErr != nil {
			continue
		}
		crew.trade = strings.TrimSpace(crew.trade)
		key.trade = domain.TradeKey(crew.trade)
		if _, seen := crews[key]; !seen {
			order = append(order, key)
		}
		crews[key] = append(crews[key], crew)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, fmt.Errorf("iterate upcoming crews: %w", err)
	}
	return crews, order, nil
}

func (s *Store) estimatedCostByTrade(ctx context.Context) (map[caseTrade]int64, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT q.case_id, li.trade, li.quantity_milli, li.unit_cost
		 FROM line_items li JOIN quotes q ON li.owner_kind = ? AND li.owner_id = q.id JOIN cases c ON c.id = q.case_id
		 WHERE c.archived_at IS NULL AND li.unit_cost > 0 AND q.status = ?
		   AND q.version = (SELECT MAX(latest.version) FROM quotes latest WHERE latest.case_id = q.case_id AND latest.status = ?)
		 UNION ALL
		 SELECT o.case_id, li.trade, li.quantity_milli, li.unit_cost
		 FROM line_items li JOIN change_orders o ON li.owner_kind = ? AND li.owner_id = o.id JOIN cases c ON c.id = o.case_id
		 WHERE c.archived_at IS NULL AND li.unit_cost > 0 AND o.status = ?`,
		ownerQuote, QuoteConfirmed, QuoteConfirmed, ownerChangeOrder, ChangeOrderApproved)
	if err != nil {
		return nil, fmt.Errorf("sum estimated costs: %w", err)
	}
	defer func() { _ = rows.Close() }()
	costs := map[caseTrade]int64{}
	for rows.Next() {
		var key caseTrade
		var line domain.LineItem
		if err := rows.Scan(&key.caseID, &key.trade, &line.QuantityMilli, &line.UnitPrice); err != nil {
			return nil, fmt.Errorf("scan estimated cost: %w", err)
		}
		key.trade = domain.TradeKey(key.trade)
		costs[key] += line.Amount()
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate estimated costs: %w", err)
	}
	return costs, nil
}

func (s *Store) spentByTrade(ctx context.Context) (map[caseTrade]int64, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT case_id, TRIM(trade), SUM(amount) FROM case_expenses WHERE NOT reimbursable GROUP BY case_id, TRIM(trade)`)
	if err != nil {
		return nil, fmt.Errorf("sum spent by trade: %w", err)
	}
	defer func() { _ = rows.Close() }()
	spent := map[caseTrade]int64{}
	for rows.Next() {
		var key caseTrade
		var amount sql.NullInt64
		if err := rows.Scan(&key.caseID, &key.trade, &amount); err != nil {
			return nil, fmt.Errorf("scan spent by trade: %w", err)
		}
		key.trade = domain.TradeKey(key.trade)
		spent[key] += amount.Int64
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate spent by trade: %w", err)
	}
	return spent, nil
}

func (s *Store) cashFlowDeposits(ctx context.Context, _ time.Time, window cashFlowWindow, _ *CashFlow) ([]CashFlowItem, error) {
	due, err := s.listDepositsDue(ctx, true)
	if err != nil {
		return nil, err
	}
	items := []CashFlowItem{}
	for _, d := range due {
		expected, err := time.Parse(time.DateOnly, d.ExpectedRefundOn)
		if err != nil {
			continue
		}
		on, ok := window.place(expected)
		if !ok {
			continue
		}
		items = append(items, CashFlowItem{
			On: dateString(on), OriginalOn: d.ExpectedRefundOn, Direction: CashIn, Kind: CashFlowDeposit, Overdue: d.Overdue,
			CaseID: d.CaseID, CaseName: d.CaseName, Label: "押金退還・" + d.Payee, Amount: d.Amount,
		})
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
