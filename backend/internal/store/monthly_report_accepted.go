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
}

func (s *Store) reportAcceptedCases(ctx context.Context, from, to time.Time) ([]ReportAcceptedCase, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT c.id, c.name, c.accepted_at,
		   COALESCE((SELECT total FROM quotes q WHERE q.case_id = c.id AND q.status = ? ORDER BY q.version DESC LIMIT 1), 0) +
		   COALESCE((SELECT SUM(total) FROM change_orders o WHERE o.case_id = c.id AND o.status = ?), 0),
		   COALESCE((SELECT tax FROM quotes q WHERE q.case_id = c.id AND q.status = ? ORDER BY q.version DESC LIMIT 1), 0) +
		   COALESCE((SELECT SUM(tax) FROM change_orders o WHERE o.case_id = c.id AND o.status = ?), 0),
		   COALESCE((SELECT SUM(amount) FROM case_expenses e WHERE e.case_id = c.id AND NOT e.reimbursable), 0)
		 FROM cases c WHERE c.accepted_at >= ? AND c.accepted_at < ?
		 ORDER BY c.accepted_at, c.id`, QuoteConfirmed, ChangeOrderApproved, QuoteConfirmed, ChangeOrderApproved, formatTime(from), formatTime(to))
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
	rows, err := s.db.QueryContext(ctx,
		`SELECT q.case_id, li.quantity_milli, li.unit_price, li.unit_cost
		 FROM line_items li JOIN quotes q ON li.owner_kind = ? AND li.owner_id = q.id JOIN cases c ON c.id = q.case_id
		 WHERE c.accepted_at >= ? AND c.accepted_at < ? AND q.status = ?
		   AND q.version = (SELECT MAX(latest.version) FROM quotes latest WHERE latest.case_id = q.case_id AND latest.status = ?)
		 UNION ALL
		 SELECT o.case_id, li.quantity_milli, li.unit_price, li.unit_cost
		 FROM line_items li JOIN change_orders o ON li.owner_kind = ? AND li.owner_id = o.id JOIN cases c ON c.id = o.case_id
		 WHERE c.accepted_at >= ? AND c.accepted_at < ? AND o.status = ?`,
		ownerQuote, formatTime(from), formatTime(to), QuoteConfirmed, QuoteConfirmed,
		ownerChangeOrder, formatTime(from), formatTime(to), ChangeOrderApproved)
	if err != nil {
		return nil, fmt.Errorf("sum accepted case costs: %w", err)
	}
	defer func() { _ = rows.Close() }()
	index := map[int64]int{}
	for i, c := range cases {
		index[c.CaseID] = i
	}
	for rows.Next() {
		var caseID, quantityMilli, unitPrice, unitCost int64
		if err := rows.Scan(&caseID, &quantityMilli, &unitPrice, &unitCost); err != nil {
			return nil, fmt.Errorf("scan accepted case cost: %w", err)
		}
		i, ok := index[caseID]
		if !ok {
			continue
		}
		if unitCost > 0 {
			cases[i].EstimatedCost += domain.LineItem{QuantityMilli: quantityMilli, UnitPrice: unitCost}.Amount()
		} else if (domain.LineItem{QuantityMilli: quantityMilli, UnitPrice: unitPrice}).Amount() > 0 {
			cases[i].MissingCostItems++
		}
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate accepted case costs: %w", err)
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
