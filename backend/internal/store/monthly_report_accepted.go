package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type ReportAcceptedCase struct {
	CaseID           int64  `json:"caseId"`
	CaseName         string `json:"caseName"`
	AcceptedOn       string `json:"acceptedOn"`
	ContractTotal    int64  `json:"contractTotal"`
	ContractTax      int64  `json:"contractTax"`
	EstimatedCost    int64  `json:"estimatedCost"`
	MissingCostItems int    `json:"missingCostItems"`
	ExpenseTotal     int64  `json:"expenseTotal"`
	FinishedCost     int64  `json:"finishedCost"`
	CostsIncomplete  bool   `json:"costsIncomplete"`
}

func (s *Store) reportAcceptedCases(ctx context.Context, from, to time.Time) ([]ReportAcceptedCase, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT c.id, c.name, c.accepted_at,`+caseMoneyColumns+`
		 FROM `+realCases+` c WHERE c.accepted_at >= ? AND c.accepted_at < ?
		 ORDER BY c.accepted_at, c.id`, formatTime(from), formatTime(to))
	if err != nil {
		return nil, fmt.Errorf("list report accepted cases: %w", err)
	}
	defer func() { _ = rows.Close() }()
	result := []ReportAcceptedCase{}
	for rows.Next() {
		var c ReportAcceptedCase
		var acceptedAt sql.NullString
		if err := rows.Scan(&c.CaseID, &c.CaseName, &acceptedAt, &c.ContractTotal, &c.ContractTax, &c.ExpenseTotal); err != nil {
			return nil, fmt.Errorf("scan report accepted case: %w", err)
		}
		if accepted := parseTime(acceptedAt); accepted != nil {
			c.AcceptedOn = accepted.In(domain.Taipei).Format(time.DateOnly)
		}
		result = append(result, c)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate report accepted cases: %w", err)
	}
	_ = rows.Close()
	return s.withEstimatedCosts(ctx, result, from, to)
}

func (s *Store) withEstimatedCosts(ctx context.Context, cases []ReportAcceptedCase, from, to time.Time) ([]ReportAcceptedCase, error) {
	if len(cases) == 0 {
		return cases, nil
	}
	profits, err := s.caseProfits(ctx, `NOT c.is_sample AND c.accepted_at >= ? AND c.accepted_at < ?`, formatTime(from), formatTime(to))
	if err != nil {
		return nil, err
	}
	for i := range cases {
		if profit := profits[cases[i].CaseID]; profit != nil {
			cases[i].EstimatedCost, cases[i].MissingCostItems = profit.EstimatedCost()
			cases[i].FinishedCost, cases[i].CostsIncomplete = profit.FinishedCost, profit.CostsIncomplete()
		}
	}
	return cases, nil
}

func (s *Store) AcceptedCasesInMonth(ctx context.Context, month string) ([]ReportAcceptedCase, error) {
	start, err := ParseLedgerMonth(month)
	if err != nil {
		return nil, err
	}
	return s.reportAcceptedCases(ctx, start, start.AddDate(0, 1, 0))
}
