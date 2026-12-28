package store

import (
	"context"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type catalogKey struct{ trade, name, unit, brandModel string }

type catalogPrice struct {
	price, cost int64
	updatedAt   time.Time
}

func catalogKeyOf(item domain.LineItem) catalogKey {
	return catalogKey{item.Trade, item.Name, item.Unit, item.BrandModel}
}

func (known catalogPrice) applyTo(item domain.LineItem) domain.LineItem {
	item.UnitPrice = known.price
	if known.cost > 0 {
		item.UnitCost = known.cost
	}
	return item
}

func catalogPricesOf(ctx context.Context, q queryer, items []domain.LineItem) (map[catalogKey]catalogPrice, error) {
	names := make([]string, len(items))
	for i, item := range items {
		names[i] = item.Name
	}
	prices := map[catalogKey]catalogPrice{}
	err := eachRow(ctx, q, "catalog prices",
		`SELECT trade, name, unit, brand_model, unit_price, unit_cost, updated_at FROM catalog_items WHERE name = ANY(?)`, []any{names},
		func(row rowScanner) error {
			var key catalogKey
			var known catalogPrice
			var updatedAt string
			if err := row.Scan(&key.trade, &key.name, &key.unit, &key.brandModel, &known.price, &known.cost, &updatedAt); err != nil {
				return err
			}
			known.updatedAt = mustParseTime(updatedAt)
			prices[key] = known
			return nil
		})
	return prices, err
}

func markCutsToFit(ctx context.Context, tx *Tx, items, saved []domain.LineItem) ([]domain.LineItem, error) {
	prices, err := catalogPricesOf(ctx, tx, saved)
	if err != nil {
		return nil, err
	}
	library := map[domain.Product]int64{}
	for _, item := range saved {
		library[domain.ProductOf(item)] = prices[catalogKeyOf(item)].price
	}
	return domain.MarkCutsToFit(items, saved, library), nil
}
