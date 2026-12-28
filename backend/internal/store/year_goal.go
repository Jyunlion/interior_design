package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxYearGoal = 1_000_000_000

	yearCases = `NOT c.is_sample AND ((c.accepted_at >= ? AND c.accepted_at < ?) OR (c.accepted_at IS NULL AND (c.archived_at IS NULL OR c.archived_at >= ?)) OR c.id IN (` + habitCases + `))`
)

type YearGoalInput struct {
	Amount int64 `json:"amount"`
}

type YearDesignFees struct {
	Received int64 `json:"received"`
	Asked    int64 `json:"asked"`
	Unasked  int64 `json:"unasked"`
}

type YearGoal struct {
	Year             string `json:"year"`
	Today            string `json:"today"`
	Goal             int64  `json:"goal"`
	IssuesInvoices   bool   `json:"issuesInvoices"`
	Earned           int64  `json:"earned"`
	ByYearEnd        int64  `json:"byYearEnd"`
	StudioCostsPaid  int64  `json:"studioCostsPaid"`
	StudioCostsAhead int64  `json:"studioCostsAhead"`
	NewCaseWeeks     int    `json:"newCaseWeeks"`
	NewCaseFinishOn  string `json:"newCaseFinishOn"`

	DesignFees YearDesignFees `json:"designFees"`
	domain.YearCases
}

type yearSettings struct {
	goal           int64
	issuesInvoices bool
	designFees     YearDesignFees
}

func (s *Store) YearGoal(ctx context.Context) (YearGoal, error) {
	today := s.calendarToday()
	start := time.Date(today.Year(), time.January, 1, 0, 0, 0, 0, domain.Taipei)
	end := start.AddDate(1, 0, 0)
	year := YearGoal{Year: start.Format("2006"), Today: dateString(today)}
	var settings yearSettings
	var cases []domain.YearCaseInput
	var costs []caseCosts
	var past []domain.PastCase
	var studioCosts plannedStudioCosts
	bounds := []any{formatTime(start), formatTime(end), formatTime(start)}
	err := s.Together(ctx,
		readInto(&settings, func(ctx context.Context) (yearSettings, error) { return s.yearSettings(ctx, start, end) }),
		readInto(&cases, func(ctx context.Context) ([]domain.YearCaseInput, error) { return s.yearCases(ctx, bounds) }),
		readInto(&costs, func(ctx context.Context) ([]caseCosts, error) { return s.listCaseCosts(ctx, yearCases, bounds...) }),
		readInto(&past, s.pastCases),
		readInto(&studioCosts, s.plannedStudioCosts))
	if err != nil {
		return YearGoal{}, err
	}
	year.Goal, year.IssuesInvoices, year.DesignFees = settings.goal, settings.issuesInvoices, settings.designFees
	year.StudioCostsPaid = studioCosts.totalBetween(calendarDate(start), today)
	year.StudioCostsAhead = studioCosts.totalBetween(today.AddDate(0, 0, 1), calendarDate(end).AddDate(0, 0, -1))
	year.YearCases = domain.YearCasesOf(withMoney(cases, costs), year.Today)
	year.NewCaseWeeks = domain.CaseHabitsOf(past, 0).Weeks
	year.NewCaseFinishOn = dateString(domain.FinishOfNewCase(today, year.NewCaseWeeks))
	year.add()
	return year, nil
}

func (y *YearGoal) add() {
	y.Earned = y.DesignFees.Received - y.StudioCostsPaid
	for _, done := range y.Done {
		y.Earned += done.Profit
	}
	y.ByYearEnd = y.Earned + y.DesignFees.Asked - y.StudioCostsAhead
	for _, open := range y.InHand {
		y.ByYearEnd += open.Profit
	}
}

func (c plannedStudioCosts) totalBetween(from, to time.Time) int64 {
	var total int64
	for _, payment := range c.dueBetween(from, to) {
		total += payment.Amount
	}
	return total
}

func withMoney(cases []domain.YearCaseInput, costs []caseCosts) []domain.YearCaseInput {
	costOf := make(map[int64]caseCosts, len(costs))
	for _, c := range costs {
		costOf[c.caseID] = c
	}
	for i := range cases {
		c := costOf[cases[i].ID]
		cases[i].HasQuote = c.Quote != nil || len(c.Changes) > 0
		cases[i].DesignFees, cases[i].Money = c.DesignFees, c.input
	}
	return cases
}

func (s *Store) yearCases(ctx context.Context, bounds []any) ([]domain.YearCaseInput, error) {
	cases := []domain.YearCaseInput{}
	err := eachRow(ctx, s.db, "year cases",
		`SELECT c.id, c.name, c.accepted_at, c.archived_at IS NOT NULL, c.construction_finished_at IS NOT NULL,
		   GREATEST(c.finish_on, COALESCE((SELECT MAX(a.ends_on) FROM `+siteVisits+` a WHERE a.case_id = c.id), '')), c.id IN (`+habitCases+`)
		 FROM cases c WHERE `+yearCases+` ORDER BY c.id`, bounds,
		func(row rowScanner) error {
			var found domain.YearCaseInput
			var acceptedAt sql.NullString
			err := row.Scan(&found.ID, &found.Name, &acceptedAt, &found.Archived, &found.Finished, &found.FinishOn, &found.Recent)
			found.AcceptedOn = taipeiDayOf(acceptedAt)
			cases = append(cases, found)
			return err
		})
	return cases, err
}

func (s *Store) yearSettings(ctx context.Context, from, to time.Time) (yearSettings, error) {
	var settings yearSettings
	fees := &settings.designFees
	err := s.db.QueryRowContext(ctx,
		`SELECT COALESCE((SELECT year_goal FROM studio_profile WHERE id = 1), 0), COALESCE((SELECT issues_invoices FROM studio_profile WHERE id = 1), false),
		   COALESCE(SUM(fee.received), 0), COALESCE(SUM(fee.left_over) FILTER (WHERE fee.asked), 0), COALESCE(SUM(fee.left_over) FILTER (WHERE NOT fee.asked), 0)
		 FROM (SELECT m.requested_at IS NOT NULL AS asked,
		     (SELECT SUM(p.amount) FROM milestone_payments p WHERE p.milestone_id = m.id AND p.paid_at >= ? AND p.paid_at < ?) AS received,
		     CASE WHEN c.archived_at IS NULL AND m.paid_at IS NULL THEN GREATEST(m.amount - m.waived_amount - COALESCE((SELECT SUM(p.amount) FROM milestone_payments p WHERE p.milestone_id = m.id), 0), 0) ELSE 0 END AS left_over
		   FROM payment_milestones m JOIN `+realCases+` c ON c.id = m.case_id WHERE m.kind = ?) fee`,
		formatTime(from), formatTime(to), MilestoneDesign).Scan(&settings.goal, &settings.issuesInvoices, &fees.Received, &fees.Asked, &fees.Unasked)
	if err != nil {
		return yearSettings{}, fmt.Errorf("year goal settings: %w", err)
	}
	return settings, nil
}

func (s *Store) SaveYearGoal(ctx context.Context, input YearGoalInput) (YearGoal, error) {
	if input.Amount < 0 || input.Amount > maxYearGoal {
		return YearGoal{}, fmt.Errorf("%w: year goal is out of range", ErrInvalid)
	}
	if _, err := s.db.ExecContext(ctx,
		`INSERT INTO studio_profile (id, year_goal, updated_at) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET year_goal = EXCLUDED.year_goal, updated_at = EXCLUDED.updated_at`, input.Amount, s.timestamp()); err != nil {
		return YearGoal{}, fmt.Errorf("save year goal: %w", err)
	}
	return s.YearGoal(ctx)
}
