package store

import (
	"context"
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
	UseCount  int64     `json:"useCount"`
	UpdatedAt time.Time `json:"updatedAt"`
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
	pattern := "%" + strings.TrimSpace(query) + "%"
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, trade, name, unit, unit_price, brand_model, use_count, updated_at, unit_cost FROM catalog_items
		 WHERE trade ILIKE ? OR name ILIKE ? OR brand_model ILIKE ?
		 ORDER BY use_count DESC, updated_at DESC, id LIMIT 200`, pattern, pattern, pattern)
	if err != nil {
		return nil, fmt.Errorf("list catalog: %w", err)
	}
	defer func() { _ = rows.Close() }()
	items := []CatalogItem{}
	for rows.Next() {
		var item CatalogItem
		var updatedAt string
		if err := rows.Scan(&item.ID, &item.Trade, &item.Name, &item.Unit, &item.UnitPrice, &item.BrandModel, &item.UseCount, &updatedAt, &item.UnitCost); err != nil {
			return nil, fmt.Errorf("scan catalog: %w", err)
		}
		item.UpdatedAt = mustParseTime(updatedAt)
		items = append(items, item)
	}
	return items, rows.Err()
}

func (s *Store) CreateCatalogItem(ctx context.Context, input CatalogInput) (CatalogItem, error) {
	input, err := input.normalized()
	if err != nil {
		return CatalogItem{}, err
	}
	var id int64
	err = s.db.QueryRowContext(ctx,
		`INSERT INTO catalog_items (trade, name, unit, unit_price, brand_model, updated_at, unit_cost) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		input.Trade, input.Name, input.Unit, input.UnitPrice, input.BrandModel, s.timestamp(), input.UnitCost).Scan(&id)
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
	result, err := s.db.ExecContext(ctx,
		`UPDATE catalog_items SET trade = ?, name = ?, unit = ?, unit_price = ?, brand_model = ?, updated_at = ?, unit_cost = ? WHERE id = ?`,
		input.Trade, input.Name, input.Unit, input.UnitPrice, input.BrandModel, s.timestamp(), input.UnitCost, id)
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
	var item CatalogItem
	var updatedAt string
	err := s.db.QueryRowContext(ctx,
		`SELECT id, trade, name, unit, unit_price, brand_model, use_count, updated_at, unit_cost FROM catalog_items WHERE id = ?`, id).
		Scan(&item.ID, &item.Trade, &item.Name, &item.Unit, &item.UnitPrice, &item.BrandModel, &item.UseCount, &updatedAt, &item.UnitCost)
	if err != nil {
		return CatalogItem{}, notFoundIfNoRows(err)
	}
	item.UpdatedAt = mustParseTime(updatedAt)
	return item, nil
}

func learnCatalog(ctx context.Context, tx *Tx, items []domain.LineItem, now string) error {
	for _, item := range items {
		if item.QuantityMilli < 0 {
			continue
		}
		_, err := tx.ExecContext(ctx,
			`INSERT INTO catalog_items (trade, name, unit, unit_price, brand_model, use_count, updated_at, unit_cost)
			 VALUES (?, ?, ?, ?, ?, 1, ?, ?)
			 ON CONFLICT (trade, name, unit, brand_model)
			 DO UPDATE SET unit_price = excluded.unit_price, use_count = catalog_items.use_count + 1, updated_at = excluded.updated_at,
			   unit_cost = CASE WHEN excluded.unit_cost > 0 THEN excluded.unit_cost ELSE catalog_items.unit_cost END`,
			item.Trade, item.Name, item.Unit, item.UnitPrice, item.BrandModel, now, item.UnitCost)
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
