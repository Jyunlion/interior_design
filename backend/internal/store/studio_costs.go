package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxStudioCost          = 1_000_000_000
	maxStudioCostNameRunes = 40

	studioCostPastShown  = 2
	studioCostAheadShown = 2
	monthsPerYear        = 12
	studioCostYearsAhead = 3
)

type StudioCostInput struct {
	Name        string `json:"name"`
	Amount      int64  `json:"amount"`
	Day         int    `json:"day"`
	EveryMonths int    `json:"everyMonths"`
	FromMonth   string `json:"fromMonth"`
	LastMonth   string `json:"lastMonth"`
}

type StudioCostMonthInput struct {
	Amount *int64 `json:"amount"`
}

type StudioCostPayment struct {
	CostID int64 `json:"costId"`
	Once   bool  `json:"once,omitempty"`
	domain.StudioCostDue
}

type StudioCost struct {
	ID int64 `json:"id"`
	domain.StudioCostTerms
	KeepsPast bool                   `json:"keepsPast"`
	EditFrom  string                 `json:"editFrom"`
	Months    []domain.StudioCostDue `json:"months"`
}

type StudioCosts struct {
	Today        string       `json:"today"`
	MonthlyTotal int64        `json:"monthlyTotal"`
	Costs        []StudioCost `json:"costs"`
	SavedID      int64        `json:"savedId,omitempty"`
}

type plannedStudioCost struct {
	id      int64
	addedOn string
	plan    domain.StudioCostPlan
}

type plannedStudioCosts []plannedStudioCost

func (i StudioCostInput) terms() (domain.StudioCostTerms, error) {
	terms := domain.StudioCostTerms(i)
	terms.Name = strings.TrimSpace(terms.Name)
	switch {
	case terms.Name == "" || utf8.RuneCountInString(terms.Name) > maxStudioCostNameRunes:
		return terms, fmt.Errorf("%w: studio cost name must be 1 to %d characters", ErrInvalid, maxStudioCostNameRunes)
	case terms.Amount <= 0 || terms.Amount > maxStudioCost:
		return terms, fmt.Errorf("%w: studio cost amount is out of range", ErrInvalid)
	case !domain.StudioCostDayAllowed(terms.Day):
		return terms, fmt.Errorf("%w: studio cost day must be 1 to 31", ErrInvalid)
	case !domain.StudioCostIntervalAllowed(terms.EveryMonths):
		return terms, fmt.Errorf("%w: studio cost interval is not supported", ErrInvalid)
	}
	if _, err := ParseLedgerMonth(terms.FromMonth); err != nil {
		return terms, err
	}
	if terms.LastMonth == "" {
		return terms, nil
	}
	if _, err := ParseLedgerMonth(terms.LastMonth); err != nil {
		return terms, err
	}
	if terms.EveryMonths == domain.StudioCostOnce || terms.LastMonth < terms.FromMonth {
		return terms, fmt.Errorf("%w: studio cost cannot end before it starts", ErrInvalid)
	}
	return terms, nil
}

func (c plannedStudioCost) latest() domain.StudioCostTerms {
	return c.plan.Versions[len(c.plan.Versions)-1]
}

func (c plannedStudioCost) once() bool {
	return c.latest().EveryMonths == domain.StudioCostOnce
}

func (c plannedStudioCost) startsBy(day time.Time) bool {
	return len(c.plan.DueBetween(time.Time{}, day)) > 0
}

func (c plannedStudioCost) keepsPast(today time.Time) bool {
	return !c.once() && c.addedOn != dateString(today) && c.startsBy(today)
}

func (c plannedStudioCost) shown(today time.Time) StudioCost {
	past := c.plan.DueBetween(time.Time{}, today)
	ahead := c.plan.DueBetween(today.AddDate(0, 0, 1), today.AddDate(studioCostYearsAhead, 0, 0))
	cost := StudioCost{ID: c.id, StudioCostTerms: c.latest(), KeepsPast: c.keepsPast(today), EditFrom: c.latest().FromMonth}
	if cost.KeepsPast {
		cost.EditFrom = domain.MonthOfDay(today)
		if len(ahead) > 0 {
			cost.EditFrom = ahead[0].Month
		}
	}
	cost.Months = slices.Concat(past[max(0, len(past)-studioCostPastShown):], ahead[:min(len(ahead), studioCostAheadShown)])
	return cost
}

func (c plannedStudioCosts) dueBetween(from, to time.Time) []StudioCostPayment {
	payments := []StudioCostPayment{}
	for _, cost := range c {
		for _, due := range cost.plan.DueBetween(from, to) {
			payments = append(payments, StudioCostPayment{CostID: cost.id, Once: cost.once(), StudioCostDue: due})
		}
	}
	slices.SortStableFunc(payments, func(a, b StudioCostPayment) int { return strings.Compare(a.On, b.On) })
	return payments
}

func parsePeriod(from, to string) (start, end time.Time, err error) {
	if start, err = time.Parse(time.DateOnly, from); err != nil {
		return start, end, fmt.Errorf("period start: %w", err)
	}
	if end, err = time.Parse(time.DateOnly, to); err != nil {
		return start, end, fmt.Errorf("period end: %w", err)
	}
	return start, end, nil
}

func (c plannedStudioCosts) paidBetween(from, to string) ([]StudioCostPayment, error) {
	start, end, err := parsePeriod(from, to)
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(c.dueBetween(start, end), func(payment StudioCostPayment) bool { return payment.Amount == 0 }), nil
}

func (c plannedStudioCosts) movesBetween(from, to string) ([]CashMove, error) {
	start, end, err := parsePeriod(from, to)
	if err != nil {
		return nil, err
	}
	due := c.dueBetween(start, end)
	moves := make([]CashMove, len(due))
	for i, payment := range due {
		moves[i] = CashMove{Kind: CashMoveStudioCost, ID: payment.CostID, On: payment.On, Direction: CashOut, Label: payment.Name, Amount: payment.Amount, StudioCost: &payment}
	}
	return moves, nil
}

func (c plannedStudioCosts) cashFlowItems(window cashFlowWindow) []CashFlowItem {
	items := []CashFlowItem{}
	until := dateString(window.until)
	for _, payment := range c.dueBetween(window.today.AddDate(0, 0, 1), window.today.AddDate(studioCostYearsAhead, 0, 0)) {
		if payment.Amount == 0 || (!payment.Once && payment.On > until) {
			continue
		}
		items = append(items, CashFlowItem{
			On: payment.On, OriginalOn: payment.On, Direction: CashOut, Kind: CashFlowStudioCost, Label: payment.Name, Amount: payment.Amount, StudioCostID: payment.CostID,
		})
	}
	return items
}

func (c plannedStudioCosts) monthlyTotal(today time.Time) int64 {
	var yearly int64
	for _, cost := range c {
		terms := cost.latest()
		if cost.once() || cost.plan.StoppedOn != "" || (terms.LastMonth != "" && terms.LastMonth < domain.MonthOfDay(today)) {
			continue
		}
		yearly += terms.Amount * int64(monthsPerYear/terms.EveryMonths)
	}
	return (yearly + monthsPerYear/2) / monthsPerYear
}

func (s *Store) plannedStudioCosts(ctx context.Context) (plannedStudioCosts, error) {
	return loadStudioCosts(ctx, s.db, `TRUE`)
}

func loadStudioCosts(ctx context.Context, q queryer, filter string, args ...any) (plannedStudioCosts, error) {
	costs := plannedStudioCosts{}
	err := eachRow(ctx, q, "studio costs",
		`SELECT c.id, c.stopped_on, c.created_at,
		   (SELECT CAST(json_agg(json_build_object('name', t.name, 'amount', t.amount, 'day', t.day, 'everyMonths', t.every_months, 'fromMonth', t.from_month, 'lastMonth', t.last_month) ORDER BY t.from_month) AS TEXT)
		    FROM studio_cost_terms t WHERE t.studio_cost_id = c.id),
		   COALESCE((SELECT CAST(json_object_agg(m.month, m.amount) AS TEXT) FROM studio_cost_months m WHERE m.studio_cost_id = c.id), '{}')
		 FROM studio_costs c WHERE `+filter+` ORDER BY c.id`, args,
		func(row rowScanner) error {
			var cost plannedStudioCost
			var createdAt, versions, months string
			if err := row.Scan(&cost.id, &cost.plan.StoppedOn, &createdAt, &versions, &months); err != nil {
				return err
			}
			added, err := time.Parse(time.RFC3339, createdAt)
			if err != nil {
				return fmt.Errorf("studio cost created at: %w", err)
			}
			cost.addedOn = added.In(domain.Taipei).Format(time.DateOnly)
			if err := json.Unmarshal([]byte(versions), &cost.plan.Versions); err != nil {
				return fmt.Errorf("decode studio cost terms: %w", err)
			}
			if err := json.Unmarshal([]byte(months), &cost.plan.MonthsPaid); err != nil {
				return fmt.Errorf("decode studio cost months: %w", err)
			}
			costs = append(costs, cost)
			return nil
		})
	return costs, err
}

func (s *Store) calendarToday() time.Time {
	return calendarDate(s.Now().In(domain.Taipei))
}

func (s *Store) StudioCosts(ctx context.Context) (StudioCosts, error) {
	planned, err := s.plannedStudioCosts(ctx)
	if err != nil {
		return StudioCosts{}, err
	}
	today := s.calendarToday()
	listed := StudioCosts{Today: dateString(today), MonthlyTotal: planned.monthlyTotal(today), Costs: []StudioCost{}}
	for _, cost := range planned {
		if cost.plan.StoppedOn == "" {
			listed.Costs = append(listed.Costs, cost.shown(today))
		}
	}
	return listed, nil
}

func (s *Store) studioCostsAfterSaving(ctx context.Context, id int64) (StudioCosts, error) {
	listed, err := s.StudioCosts(ctx)
	listed.SavedID = id
	return listed, err
}

func (s *Store) CreateStudioCost(ctx context.Context, input StudioCostInput) (StudioCosts, error) {
	terms, err := input.terms()
	if err != nil {
		return StudioCosts{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `INSERT INTO studio_costs (created_at) VALUES (?) RETURNING id`, s.timestamp()).Scan(&id); err != nil {
			return fmt.Errorf("insert studio cost: %w", err)
		}
		return insertStudioCostTerms(ctx, tx, id, terms)
	})
	if err != nil {
		return StudioCosts{}, err
	}
	return s.studioCostsAfterSaving(ctx, id)
}

func insertStudioCostTerms(ctx context.Context, tx *Tx, id int64, terms domain.StudioCostTerms) error {
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO studio_cost_terms (studio_cost_id, from_month, name, amount, day, every_months, last_month) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		id, terms.FromMonth, terms.Name, terms.Amount, terms.Day, terms.EveryMonths, terms.LastMonth); err != nil {
		return fmt.Errorf("insert studio cost terms: %w", err)
	}
	return nil
}

func (s *Store) UpdateStudioCost(ctx context.Context, id int64, input StudioCostInput) (StudioCosts, error) {
	terms, err := input.terms()
	if err != nil {
		return StudioCosts{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		cost, err := lockStudioCost(ctx, tx, id)
		if err != nil {
			return err
		}
		today := s.calendarToday()
		once := terms.EveryMonths == domain.StudioCostOnce
		if cost.plan.StoppedOn != "" || cost.once() != once {
			return fmt.Errorf("%w: studio cost cannot be changed this way", ErrInvalid)
		}
		if !once && cost.addedOn != dateString(today) && terms.FromMonth < domain.MonthOfDay(today) {
			return fmt.Errorf("%w: past months of a studio cost do not change", ErrInvalid)
		}
		replacedFrom := ""
		if cost.keepsPast(today) {
			replacedFrom = terms.FromMonth
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM studio_cost_terms WHERE studio_cost_id = ? AND from_month >= ?`, id, replacedFrom); err != nil {
			return fmt.Errorf("replace studio cost terms: %w", err)
		}
		return insertStudioCostTerms(ctx, tx, id, terms)
	})
	if err != nil {
		return StudioCosts{}, err
	}
	return s.studioCostsAfterSaving(ctx, id)
}

func lockStudioCost(ctx context.Context, tx *Tx, id int64) (plannedStudioCost, error) {
	if _, err := tx.ExecContext(ctx, `SELECT id FROM studio_costs WHERE id = ? FOR UPDATE`, id); err != nil {
		return plannedStudioCost{}, fmt.Errorf("lock studio cost: %w", err)
	}
	costs, err := loadStudioCosts(ctx, tx, `c.id = ?`, id)
	if err != nil {
		return plannedStudioCost{}, err
	}
	if len(costs) == 0 {
		return plannedStudioCost{}, ErrNotFound
	}
	return costs[0], nil
}

func (s *Store) DeleteStudioCost(ctx context.Context, id int64) (StudioCosts, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		cost, err := lockStudioCost(ctx, tx, id)
		if err != nil {
			return err
		}
		if cost.plan.StoppedOn != "" {
			return ErrNotFound
		}
		today := s.calendarToday()
		statement, args := `DELETE FROM studio_costs WHERE id = ?`, []any{id}
		if cost.keepsPast(today) {
			statement, args = `UPDATE studio_costs SET stopped_on = ? WHERE id = ?`, []any{dateString(today), id}
		}
		if _, err := tx.ExecContext(ctx, statement, args...); err != nil {
			return fmt.Errorf("delete studio cost: %w", err)
		}
		return nil
	})
	if err != nil {
		return StudioCosts{}, err
	}
	return s.StudioCosts(ctx)
}

func (s *Store) SetStudioCostMonth(ctx context.Context, id int64, month string, input StudioCostMonthInput) (StudioCosts, error) {
	if input.Amount != nil && (*input.Amount < 0 || *input.Amount > maxStudioCost) {
		return StudioCosts{}, fmt.Errorf("%w: studio cost amount is out of range", ErrInvalid)
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		cost, err := lockStudioCost(ctx, tx, id)
		if err != nil {
			return err
		}
		if _, due := cost.plan.DueInMonth(month); !due || cost.once() {
			return fmt.Errorf("%w: studio cost is not due in that month", ErrInvalid)
		}
		if input.Amount == nil {
			_, err = tx.ExecContext(ctx, `DELETE FROM studio_cost_months WHERE studio_cost_id = ? AND month = ?`, id, month)
		} else {
			_, err = tx.ExecContext(ctx,
				`INSERT INTO studio_cost_months (studio_cost_id, month, amount) VALUES (?, ?, ?) ON CONFLICT (studio_cost_id, month) DO UPDATE SET amount = EXCLUDED.amount`, id, month, *input.Amount)
		}
		if err != nil {
			return fmt.Errorf("set studio cost month: %w", err)
		}
		return nil
	})
	if err != nil {
		return StudioCosts{}, err
	}
	return s.studioCostsAfterSaving(ctx, id)
}
