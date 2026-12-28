package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type QuoteCopy struct {
	FromQuoteID         int64
	WithApprovedChanges bool
}

type scopeQueryer interface {
	queryer
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

type finalScope struct {
	quoteID int64
	items   []domain.LineItem
	quoted  []domain.LineItem
}

func loadFinalScope(ctx context.Context, q scopeQueryer, caseID, fallbackQuoteID int64) (finalScope, error) {
	scope := finalScope{quoteID: fallbackQuoteID}
	err := q.QueryRowContext(ctx,
		`SELECT id FROM quotes WHERE case_id = ? AND status = ? ORDER BY version DESC LIMIT 1`, caseID, QuoteConfirmed).Scan(&scope.quoteID)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return finalScope{}, fmt.Errorf("latest confirmed quote: %w", err)
	}
	quoteItems, err := loadItems(ctx, q, ownerQuote, scope.quoteID)
	if err != nil {
		return finalScope{}, err
	}
	changes, err := approvedChangeOrderItems(ctx, q, caseID)
	if err != nil {
		return finalScope{}, err
	}
	scope.items, scope.quoted = domain.FinalScope(quoteItems, changes), quoteItems
	return scope, nil
}

func approvedChangeOrderItems(ctx context.Context, q queryer, caseID int64) ([][]domain.LineItem, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT id FROM change_orders WHERE case_id = ? AND status = ? ORDER BY number`, caseID, ChangeOrderApproved)
	if err != nil {
		return nil, fmt.Errorf("list approved change orders: %w", err)
	}
	ids, err := collectIDs(rows)
	if err != nil {
		return nil, err
	}
	changes := make([][]domain.LineItem, 0, len(ids))
	for _, id := range ids {
		items, err := loadItems(ctx, q, ownerChangeOrder, id)
		if err != nil {
			return nil, err
		}
		changes = append(changes, items)
	}
	return changes, nil
}

func (s *Store) addFinalScopes(ctx context.Context, sources []QuoteSource) error {
	for i := range sources {
		if sources[i].ApprovedChangeOrders == 0 {
			continue
		}
		scope, err := loadFinalScope(ctx, s.db, sources[i].CaseID, sources[i].QuoteID)
		if err != nil {
			return err
		}
		sources[i].FinalTotal = domain.Total(scope.items)
		sources[i].FinalItemCount = len(scope.items)
	}
	return nil
}
