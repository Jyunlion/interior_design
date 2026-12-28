package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

type BudgetQuote struct {
	QuoteID int64  `json:"quoteId"`
	Version int64  `json:"version"`
	Status  string `json:"status"`
	Total   int64  `json:"total"`
	TaxRate int    `json:"taxRate"`

	PendingChangeCount int    `json:"pendingChangeCount,omitempty"`
	BudgetText         string `json:"budgetText,omitempty"`
}

func (q *BudgetQuote) Unsigned() *QuoteVersion {
	if q == nil || q.Status != string(QuoteDraft) && q.Status != string(QuoteSent) {
		return nil
	}
	return &QuoteVersion{ID: q.QuoteID, Version: q.Version, Status: QuoteStatus(q.Status)}
}

func (s *Store) LatestBudgetQuote(ctx context.Context, caseID int64) (*BudgetQuote, error) {
	var quote BudgetQuote
	err := s.db.QueryRowContext(ctx,
		`SELECT id, version, status, total, tax_rate,
			(SELECT COUNT(*) FROM change_orders o WHERE o.case_id = quotes.case_id AND o.status = ?),
			COALESCE((SELECT i.budget_text FROM client_intakes i JOIN cases c ON c.id = i.case_id
				WHERE i.case_id = quotes.case_id AND i.budget = c.budget LIMIT 1), '')
		FROM quotes WHERE case_id = ? ORDER BY version DESC LIMIT 1`, ChangeOrderSent, caseID).
		Scan(&quote.QuoteID, &quote.Version, &quote.Status, &quote.Total, &quote.TaxRate, &quote.PendingChangeCount, &quote.BudgetText)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("latest budget quote: %w", err)
	}
	return &quote, nil
}
