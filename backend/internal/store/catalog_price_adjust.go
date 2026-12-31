package store

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CatalogPriceAdjustInput struct {
	Trades      []string         `json:"trades"`
	Mode        string           `json:"mode"`
	Value       int64            `json:"value"`
	IncludeCost bool             `json:"includeCost"`
	KeepPrice   bool             `json:"keepPrice"`
	KeepMargin  bool             `json:"keepMargin"`
	ItemIDs     []int64          `json:"itemIds"`
	Seen        []PriceCheckItem `json:"seen"`
}

type CatalogPriceChange struct {
	ID         int64  `json:"id"`
	Trade      string `json:"trade"`
	Name       string `json:"name"`
	Unit       string `json:"unit"`
	BrandModel string `json:"brandModel"`
	OldPrice   int64  `json:"oldPrice"`
	NewPrice   int64  `json:"newPrice"`
	OldCost    int64  `json:"oldCost"`
	NewCost    int64  `json:"newCost"`
	Clamped    bool   `json:"clamped"`

	priceSetAt, costSetAt string
}

type CatalogPriceAdjustResult struct {
	Trades  []string             `json:"trades"`
	Changes []CatalogPriceChange `json:"changes"`
	Clamped int                  `json:"clamped"`
	NoCost  int                  `json:"noCost"`
}

func (input CatalogPriceAdjustInput) adjustment() (domain.PriceAdjustment, map[string]bool, error) {
	adjustment := domain.PriceAdjustment{Mode: domain.PriceAdjustMode(input.Mode), Value: input.Value}
	if err := adjustment.Validate(); err != nil {
		return adjustment, nil, fmt.Errorf("%w: %w", ErrInvalid, err)
	}
	if input.KeepMargin && !input.IncludeCost {
		return adjustment, nil, fmt.Errorf("%w: only a cost change can keep the margin", ErrInvalid)
	}
	var trades map[string]bool
	if len(input.Trades) > 0 {
		trades = map[string]bool{}
		for _, trade := range input.Trades {
			trades[strings.TrimSpace(trade)] = true
		}
	}
	return adjustment, trades, nil
}

func (s *Store) PreviewCatalogPriceAdjust(ctx context.Context, input CatalogPriceAdjustInput) (CatalogPriceAdjustResult, error) {
	adjustment, trades, err := input.adjustment()
	if err != nil {
		return CatalogPriceAdjustResult{}, err
	}
	rows, err := loadCatalogPrices(ctx, s.db, "")
	if err != nil {
		return CatalogPriceAdjustResult{}, err
	}
	return planCatalogPriceAdjust(rows, adjustment, trades, input), nil
}

func (s *Store) AdjustCatalogPrices(ctx context.Context, input CatalogPriceAdjustInput) (CatalogPriceAdjustResult, error) {
	adjustment, trades, err := input.adjustment()
	if err != nil {
		return CatalogPriceAdjustResult{}, err
	}
	var result CatalogPriceAdjustResult
	err = s.inTx(ctx, func(tx *Tx) error {
		rows, err := loadCatalogPrices(ctx, tx, " FOR UPDATE")
		if err != nil {
			return err
		}
		if !pricesAsSeen(rows, input.Seen) {
			return fmt.Errorf("%w: the catalog prices changed since the preview", ErrContentChanged)
		}
		if input.ItemIDs != nil {
			rows = slices.DeleteFunc(rows, func(row CatalogPriceChange) bool { return !slices.Contains(input.ItemIDs, row.ID) })
		}
		result = planCatalogPriceAdjust(rows, adjustment, trades, input)
		if len(result.Changes) == 0 {
			return fmt.Errorf("%w: no catalog prices to adjust", ErrInvalid)
		}
		now := s.timestamp()
		for _, change := range result.Changes {
			if _, err := tx.ExecContext(ctx, `UPDATE catalog_items SET unit_price = ?, unit_cost = ?, updated_at = ?, `+datedWhenChanged+` WHERE id = ?`,
				change.NewPrice, change.NewCost, now, change.NewPrice, now, change.NewCost, now, change.ID); err != nil {
				return fmt.Errorf("adjust catalog price: %w", err)
			}
		}
		return rememberCatalogAdjustment(ctx, tx, now, result.Changes)
	})
	if err != nil {
		return CatalogPriceAdjustResult{}, err
	}
	return result, nil
}

func pricesAsSeen(rows []CatalogPriceChange, seen []PriceCheckItem) bool {
	current := make(map[PriceCheckItem]bool, len(rows))
	for _, row := range rows {
		current[PriceCheckItem{ID: row.ID, Price: row.OldPrice, Cost: row.OldCost}] = true
	}
	return !slices.ContainsFunc(seen, func(item PriceCheckItem) bool { return !current[item] })
}

func loadCatalogPrices(ctx context.Context, q queryer, lock string) ([]CatalogPriceChange, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT id, trade, name, unit, brand_model, unit_price, unit_cost, `+catalogPriceSetAt+`, `+catalogCostSetAt+` FROM catalog_items ORDER BY trade, name, id`+lock)
	if err != nil {
		return nil, fmt.Errorf("load catalog prices: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var loaded []CatalogPriceChange
	for rows.Next() {
		var row CatalogPriceChange
		if err := rows.Scan(&row.ID, &row.Trade, &row.Name, &row.Unit, &row.BrandModel, &row.OldPrice, &row.OldCost, &row.priceSetAt, &row.costSetAt); err != nil {
			return nil, fmt.Errorf("scan catalog price: %w", err)
		}
		loaded = append(loaded, row)
	}
	return loaded, rows.Err()
}

func planCatalogPriceAdjust(rows []CatalogPriceChange, adjustment domain.PriceAdjustment, trades map[string]bool, input CatalogPriceAdjustInput) CatalogPriceAdjustResult {
	result := CatalogPriceAdjustResult{Trades: []string{}, Changes: []CatalogPriceChange{}}
	for _, row := range rows {
		if (row.OldPrice > 0 || row.OldCost > 0) && !slices.Contains(result.Trades, row.Trade) {
			result.Trades = append(result.Trades, row.Trade)
		}
		if trades != nil && !trades[row.Trade] {
			continue
		}
		if row.OldPrice > 0 && row.OldCost == 0 {
			result.NoCost++
		}
		change := row
		var priceClamped, costClamped bool
		change.NewPrice, change.NewCost = row.OldPrice, row.OldCost
		if !input.KeepPrice {
			change.NewPrice, priceClamped = adjustment.Apply(row.OldPrice)
		}
		if input.IncludeCost {
			change.NewCost, costClamped = adjustment.Apply(row.OldCost)
		}
		if input.KeepMargin {
			change.NewPrice, priceClamped = domain.PriceKeepingMargin(row.OldPrice, row.OldCost, change.NewCost), false
		}
		if change.NewPrice == change.OldPrice && change.NewCost == change.OldCost {
			continue
		}
		change.Clamped = priceClamped || costClamped
		if change.Clamped {
			result.Clamped++
		}
		result.Changes = append(result.Changes, change)
	}
	slices.Sort(result.Trades)
	return result
}
