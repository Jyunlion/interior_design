package store

import (
	"context"
	"fmt"
)

type FeaturesInUse struct {
	Vendors       bool `json:"vendors"`
	CashFlow      bool `json:"cashFlow"`
	YearGoal      bool `json:"yearGoal"`
	YearSummary   bool `json:"yearSummary"`
	StudioCosts   bool `json:"studioCosts"`
	Payees        bool `json:"payees"`
	TodoTemplates bool `json:"todoTemplates"`
}

func (s *Store) FeaturesInUse(ctx context.Context) (FeaturesInUse, error) {
	var billed, received, spent, paidOut, ordered, checked, balance, goal bool
	var used FeaturesInUse
	err := s.db.QueryRowContext(ctx, `SELECT
		EXISTS (SELECT 1 FROM payment_milestones m JOIN `+realCases+` c ON c.id = m.case_id),
		EXISTS (SELECT 1 FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id JOIN `+realCases+` c ON c.id = m.case_id),
		EXISTS (SELECT 1 FROM case_expenses e JOIN `+realCases+` c ON c.id = e.case_id),
		EXISTS (SELECT 1 FROM case_expenses e JOIN `+realCases+` c ON c.id = e.case_id WHERE e.paid = 1),
		EXISTS (SELECT 1 FROM material_orders o JOIN `+realCases+` c ON c.id = o.case_id WHERE o.vendor <> ''),
		EXISTS (SELECT 1 FROM vendor_checks),
		EXISTS (SELECT 1 FROM cash_balance),
		EXISTS (SELECT 1 FROM studio_profile WHERE year_goal > 0),
		EXISTS (SELECT 1 FROM studio_costs),
		EXISTS (SELECT 1 FROM studio_todo_templates)`).
		Scan(&billed, &received, &spent, &paidOut, &ordered, &checked, &balance, &goal, &used.StudioCosts, &used.TodoTemplates)
	if err != nil {
		return FeaturesInUse{}, fmt.Errorf("read features in use: %w", err)
	}
	moneyMoved := received || spent || used.StudioCosts
	used.Vendors = spent || ordered || checked
	used.CashFlow = billed || spent || balance || used.StudioCosts
	used.YearGoal = moneyMoved || goal
	used.YearSummary = moneyMoved
	used.Payees = paidOut
	return used, nil
}
