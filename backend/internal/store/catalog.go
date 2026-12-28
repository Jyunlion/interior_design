package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CatalogInput struct {
	Trade      string `json:"trade"`
	Name       string `json:"name"`
	Unit       string `json:"unit"`
	UnitPrice  int64  `json:"unitPrice"`
	BrandModel string `json:"brandModel"`
	UnitCost   int64  `json:"unitCost"`
}

type CatalogItem struct {
	ID int64 `json:"id"`
	CatalogInput
	UseCount   int64      `json:"useCount"`
	UpdatedAt  time.Time  `json:"updatedAt"`
	LastUsedAt *time.Time `json:"lastUsedAt"`
}

const catalogColumns = `id, trade, name, unit, unit_price, brand_model, use_count, updated_at, unit_cost, last_used_at`

const suggestedCatalogLimit = 200

const (
	catalogPriceSetAt = `COALESCE(NULLIF(catalog_items.price_set_at, ''), catalog_items.updated_at)`
	catalogCostSetAt  = `COALESCE(NULLIF(catalog_items.cost_set_at, ''), catalog_items.updated_at)`

	datedWhenChanged = `price_set_at = CASE WHEN unit_price = ? THEN ` + catalogPriceSetAt + ` ELSE ? END, cost_set_at = CASE WHEN unit_cost = ? THEN ` + catalogCostSetAt + ` ELSE ? END`

	learnsPrice = `(catalog_items.unit_price = 0 OR (excluded.unit_price > catalog_items.unit_price AND excluded.price_set_at >= ` + catalogPriceSetAt + `))`
	learnsCost  = `(excluded.unit_cost > 0 AND (catalog_items.unit_cost = 0 OR excluded.cost_set_at >= ` + catalogCostSetAt + `))`
)

func scanCatalogItem(row interface{ Scan(...any) error }) (CatalogItem, error) {
	var item CatalogItem
	var updatedAt string
	var lastUsedAt sql.NullString
	err := row.Scan(&item.ID, &item.Trade, &item.Name, &item.Unit, &item.UnitPrice, &item.BrandModel, &item.UseCount, &updatedAt, &item.UnitCost, &lastUsedAt)
	if err != nil {
		return CatalogItem{}, err
	}
	item.UpdatedAt = mustParseTime(updatedAt)
	if lastUsedAt.Valid {
		used := mustParseTime(lastUsedAt.String)
		item.LastUsedAt = &used
	}
	return item, nil
}

func (input CatalogInput) normalized() (CatalogInput, error) {
	input.Trade = strings.TrimSpace(input.Trade)
	input.Name = strings.TrimSpace(input.Name)
	input.Unit = strings.TrimSpace(input.Unit)
	input.BrandModel = strings.TrimSpace(input.BrandModel)
	if input.Name == "" || input.Unit == "" {
		return input, fmt.Errorf("%w: name and unit are required", ErrInvalid)
	}
	if input.UnitPrice < 0 || input.UnitCost < 0 {
		return input, fmt.Errorf("%w: unit price must not be negative", ErrInvalid)
	}
	return input, nil
}

func (s *Store) ListCatalog(ctx context.Context, query string) ([]CatalogItem, error) {
	name := strings.TrimSpace(query)
	pattern := "%" + name + "%"
	return s.catalogItems(ctx,
		`SELECT `+catalogColumns+` FROM catalog_items
		 WHERE trade ILIKE ? OR name ILIKE ? OR brand_model ILIKE ?
		 ORDER BY lower(btrim(name)) = lower(?) DESC, use_count DESC, updated_at DESC, id LIMIT ?`, pattern, pattern, pattern, name, suggestedCatalogLimit)
}

func (s *Store) WholeCatalog(ctx context.Context) ([]CatalogItem, error) {
	return s.catalogItems(ctx, `SELECT `+catalogColumns+` FROM catalog_items ORDER BY use_count DESC, updated_at DESC, id`)
}

func (s *Store) catalogItems(ctx context.Context, query string, args ...any) ([]CatalogItem, error) {
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("list catalog: %w", err)
	}
	defer func() { _ = rows.Close() }()
	items := []CatalogItem{}
	for rows.Next() {
		item, err := scanCatalogItem(rows)
		if err != nil {
			return nil, fmt.Errorf("scan catalog: %w", err)
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s *Store) CreateCatalogItem(ctx context.Context, input CatalogInput) (CatalogItem, error) {
	input, err := input.normalized()
	if err != nil {
		return CatalogItem{}, err
	}
	now := s.timestamp()
	var id int64
	err = s.db.QueryRowContext(ctx,
		`INSERT INTO catalog_items (trade, name, unit, unit_price, brand_model, updated_at, unit_cost, price_set_at, cost_set_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		input.Trade, input.Name, input.Unit, input.UnitPrice, input.BrandModel, now, input.UnitCost, now, now).Scan(&id)
	if err != nil {
		return CatalogItem{}, fmt.Errorf("%w: catalog item already exists", ErrInvalid)
	}
	return s.getCatalogItem(ctx, id)
}

func (s *Store) UpdateCatalogItem(ctx context.Context, id int64, input CatalogInput) (CatalogItem, error) {
	input, err := input.normalized()
	if err != nil {
		return CatalogItem{}, err
	}
	now := s.timestamp()
	result, err := s.db.ExecContext(ctx,
		`UPDATE catalog_items SET trade = ?, name = ?, unit = ?, unit_price = ?, brand_model = ?, updated_at = ?, unit_cost = ?, `+datedWhenChanged+` WHERE id = ?`,
		input.Trade, input.Name, input.Unit, input.UnitPrice, input.BrandModel, now, input.UnitCost, input.UnitPrice, now, input.UnitCost, now, id)
	if err != nil {
		return CatalogItem{}, fmt.Errorf("%w: catalog item conflicts with an existing one", ErrInvalid)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return CatalogItem{}, ErrNotFound
	}
	return s.getCatalogItem(ctx, id)
}

func (s *Store) DeleteCatalogItem(ctx context.Context, id int64) error {
	result, err := s.db.ExecContext(ctx, `DELETE FROM catalog_items WHERE id = ?`, id)
	if err != nil {
		return fmt.Errorf("delete catalog: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) getCatalogItem(ctx context.Context, id int64) (CatalogItem, error) {
	item, err := scanCatalogItem(s.db.QueryRowContext(ctx, `SELECT `+catalogColumns+` FROM catalog_items WHERE id = ?`, id))
	return item, notFoundIfNoRows(err)
}

func learnCatalog(ctx context.Context, tx *Tx, caseID int64, kind ownerKind, ownerID int64, items []domain.LineItem, now string) error {
	if tx.forSample {
		return nil
	}
	if sample, err := isSampleCase(ctx, tx, caseID); sample || err != nil {
		return err
	}
	known, err := priceDatesOf(ctx, tx, kind, ownerID)
	if err != nil {
		return err
	}
	for _, item := range items {
		if item.QuantityMilli < 0 || item.IsSelectionDifference() {
			continue
		}
		dates := known.of(item, now)
		_, err := tx.ExecContext(ctx,
			`INSERT INTO catalog_items (trade, name, unit, unit_price, brand_model, use_count, updated_at, unit_cost, last_used_at, price_set_at, cost_set_at)
			 VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
			 ON CONFLICT (trade, name, unit, brand_model)
			 DO UPDATE SET use_count = catalog_items.use_count + 1, updated_at = excluded.updated_at, last_used_at = excluded.last_used_at,
			   unit_price = CASE WHEN `+learnsPrice+` THEN excluded.unit_price ELSE catalog_items.unit_price END,
			   price_set_at = CASE WHEN `+learnsPrice+` AND excluded.unit_price <> catalog_items.unit_price THEN excluded.price_set_at ELSE `+catalogPriceSetAt+` END,
			   unit_cost = CASE WHEN `+learnsCost+` THEN excluded.unit_cost ELSE catalog_items.unit_cost END,
			   cost_set_at = CASE WHEN `+learnsCost+` AND excluded.unit_cost <> catalog_items.unit_cost THEN excluded.cost_set_at ELSE `+catalogCostSetAt+` END`,
			item.Trade, item.Name, item.Unit, item.LibraryPrice(), item.BrandModel, now, item.LibraryCost(), now, dates.price, dates.cost)
		if err != nil {
			return fmt.Errorf("learn catalog: %w", err)
		}
	}
	return nil
}

type DeletedCatalogResult struct {
	Deleted int `json:"deleted"`
}

func (s *Store) DeleteUnusedUnpricedCatalog(ctx context.Context) (DeletedCatalogResult, error) {
	result, err := s.db.ExecContext(ctx, `DELETE FROM catalog_items WHERE unit_price = 0 AND use_count = 0`)
	if err != nil {
		return DeletedCatalogResult{}, fmt.Errorf("delete unpriced catalog: %w", err)
	}
	deleted, _ := result.RowsAffected()
	return DeletedCatalogResult{Deleted: int(deleted)}, nil
}
