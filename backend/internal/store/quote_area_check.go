package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type QuoteAreaCheck struct {
	SourcePing float64         `json:"sourcePing"`
	Items      []AreaCheckItem `json:"items"`
}

type AreaCheckItem struct {
	Trade         string `json:"trade"`
	Name          string `json:"name"`
	Unit          string `json:"unit"`
	QuantityMilli int64  `json:"quantityMilli"`
}

func (quote Quote) ForClient() Quote {
	quote.Items = ItemsForClient(quote.Items)
	quote.AreaCheck = nil
	quote.SignedDesignFee = nil
	quote.ReplacedIDs = nil
	quote.LeftOut = nil
	quote.Newer = nil
	quote.LastRemindedAt = nil
	quote.RemindCount = 0
	return quote
}

func parseAreaCheck(sourcePing sql.NullFloat64, items []byte) *QuoteAreaCheck {
	if !sourcePing.Valid || sourcePing.Float64 <= 0 || len(items) == 0 {
		return nil
	}
	check := QuoteAreaCheck{SourcePing: sourcePing.Float64}
	if err := json.Unmarshal(items, &check.Items); err != nil || len(check.Items) == 0 {
		return nil
	}
	return &check
}

func copiedAreaCheck(ctx context.Context, tx *Tx, fromQuoteID int64, items []domain.LineItem) (*QuoteAreaCheck, error) {
	if fromQuoteID == 0 {
		return nil, nil
	}
	var sourcePing float64
	err := tx.QueryRowContext(ctx,
		`SELECT c.area_ping FROM quotes q JOIN cases c ON c.id = q.case_id WHERE q.id = ?`, fromQuoteID).Scan(&sourcePing)
	if err != nil {
		return nil, fmt.Errorf("source case area: %w", err)
	}
	check := QuoteAreaCheck{SourcePing: sourcePing, Items: []AreaCheckItem{}}
	for _, item := range items {
		if item.QuantityMilli > 0 {
			check.Items = append(check.Items, AreaCheckItem{Trade: item.Trade, Name: item.Name, Unit: item.Unit, QuantityMilli: item.QuantityMilli})
		}
	}
	if sourcePing <= 0 || len(check.Items) == 0 {
		return nil, nil
	}
	return &check, nil
}

func saveAreaCheck(ctx context.Context, tx *Tx, quoteID int64, check *QuoteAreaCheck) error {
	if check == nil {
		return nil
	}
	encoded, err := json.Marshal(check.Items)
	if err != nil {
		return fmt.Errorf("encode area check: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE quotes SET copied_from_area_ping = ?, area_check_items = ?::jsonb WHERE id = ?`,
		check.SourcePing, string(encoded), quoteID); err != nil {
		return fmt.Errorf("save area check: %w", err)
	}
	return nil
}

func (s *Store) DismissQuoteAreaCheck(ctx context.Context, id int64) (Quote, error) {
	result, err := s.db.ExecContext(ctx, `UPDATE quotes SET copied_from_area_ping = NULL, area_check_items = NULL WHERE id = ?`, id)
	if err != nil {
		return Quote{}, fmt.Errorf("dismiss area check: %w", err)
	}
	if affected, err := result.RowsAffected(); err == nil && affected == 0 {
		return Quote{}, ErrNotFound
	}
	return s.loadQuote(ctx, id)
}

func keepAreaCheck(ctx context.Context, tx *Tx, fromQuoteID, quoteID int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE quotes n SET copied_from_area_ping = p.copied_from_area_ping, area_check_items = p.area_check_items FROM quotes p WHERE n.id = ? AND p.id = ?`, quoteID, fromQuoteID); err != nil {
		return fmt.Errorf("keep area check: %w", err)
	}
	return nil
}
