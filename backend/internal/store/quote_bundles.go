package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxQuoteBundles     = 50
	maxQuoteBundleItems = 60
	maxBundleNameRunes  = 30
)

type QuoteBundleInput struct {
	Name  string            `json:"name"`
	Items []domain.LineItem `json:"items"`
}

type QuoteBundleNameInput struct {
	Name string `json:"name"`
}

type QuoteBundle struct {
	ID        int64             `json:"id"`
	Name      string            `json:"name"`
	Items     []domain.LineItem `json:"items"`
	Total     int64             `json:"total"`
	UpdatedAt time.Time         `json:"updatedAt"`
}

type QuoteBundleItems struct {
	Items     []domain.LineItem `json:"items"`
	Refreshed int               `json:"refreshed"`
}

func normalizeBundleName(name string) (string, error) {
	name = strings.Join(strings.Fields(name), " ")
	if name == "" {
		return "", fmt.Errorf("%w: bundle name is required", ErrInvalid)
	}
	if utf8.RuneCountInString(name) > maxBundleNameRunes {
		return "", fmt.Errorf("%w: bundle name is too long", ErrInvalid)
	}
	return name, nil
}

func (input QuoteBundleInput) normalized() (QuoteBundleInput, error) {
	name, err := normalizeBundleName(input.Name)
	if err != nil {
		return input, err
	}
	input.Name = name
	if len(input.Items) == 0 {
		return input, fmt.Errorf("%w: bundle has no items", ErrInvalid)
	}
	if len(input.Items) > maxQuoteBundleItems {
		return input, fmt.Errorf("%w: too many bundle items", ErrInvalid)
	}
	items, err := normalizeItems(input.Items, false)
	if err != nil {
		return input, err
	}
	for i := range items {
		items[i].BrandModel = strings.TrimSpace(items[i].BrandModel)
		items[i].Note = strings.TrimSpace(items[i].Note)
	}
	input.Items = withoutOutletSource(items)
	return input, nil
}

func (s *Store) ListQuoteBundles(ctx context.Context) ([]QuoteBundle, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, name, items, updated_at FROM quote_bundles ORDER BY id`)
	if err != nil {
		return nil, fmt.Errorf("list quote bundles: %w", err)
	}
	defer func() { _ = rows.Close() }()
	bundles := []QuoteBundle{}
	for rows.Next() {
		bundle, err := scanQuoteBundle(rows)
		if err != nil {
			return nil, err
		}
		bundles = append(bundles, bundle)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate quote bundles: %w", err)
	}
	return bundles, nil
}

func (s *Store) CreateQuoteBundle(ctx context.Context, input QuoteBundleInput) (QuoteBundle, error) {
	input, err := input.normalized()
	if err != nil {
		return QuoteBundle{}, err
	}
	encoded, err := json.Marshal(input.Items)
	if err != nil {
		return QuoteBundle{}, fmt.Errorf("encode bundle items: %w", err)
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx, `LOCK TABLE quote_bundles IN SHARE ROW EXCLUSIVE MODE`); err != nil {
			return fmt.Errorf("lock quote bundles: %w", err)
		}
		var count, duplicates int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*), COUNT(*) FILTER (WHERE name = ?) FROM quote_bundles`, input.Name).Scan(&count, &duplicates); err != nil {
			return fmt.Errorf("count quote bundles: %w", err)
		}
		if duplicates > 0 {
			return fmt.Errorf("%w: bundle name already exists", ErrInvalid)
		}
		if count >= maxQuoteBundles {
			return fmt.Errorf("%w: too many bundles", ErrInvalid)
		}
		now := s.timestamp()
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO quote_bundles (name, items, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING id`,
			input.Name, string(encoded), now, now).Scan(&id); err != nil {
			return fmt.Errorf("insert quote bundle: %w", err)
		}
		return nil
	})
	if err != nil {
		return QuoteBundle{}, err
	}
	return s.getQuoteBundle(ctx, id)
}

func (s *Store) RenameQuoteBundle(ctx context.Context, id int64, input QuoteBundleNameInput) (QuoteBundle, error) {
	name, err := normalizeBundleName(input.Name)
	if err != nil {
		return QuoteBundle{}, err
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE quote_bundles SET name = ?, updated_at = ? WHERE id = ?
		 AND NOT EXISTS (SELECT 1 FROM quote_bundles other WHERE other.name = ? AND other.id <> ?)`,
		name, s.timestamp(), id, name, id)
	if err != nil {
		return QuoteBundle{}, fmt.Errorf("%w: bundle name already exists", ErrInvalid)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		if _, err := s.getQuoteBundle(ctx, id); err != nil {
			return QuoteBundle{}, err
		}
		return QuoteBundle{}, fmt.Errorf("%w: bundle name already exists", ErrInvalid)
	}
	return s.getQuoteBundle(ctx, id)
}

func (s *Store) DeleteQuoteBundle(ctx context.Context, id int64) error {
	result, err := s.db.ExecContext(ctx, `DELETE FROM quote_bundles WHERE id = ?`, id)
	if err != nil {
		return fmt.Errorf("delete quote bundle: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) QuoteBundleItemsWithCatalogPrices(ctx context.Context, id int64) (QuoteBundleItems, error) {
	bundle, err := s.getQuoteBundle(ctx, id)
	if err != nil {
		return QuoteBundleItems{}, err
	}
	result := QuoteBundleItems{Items: bundle.Items}
	for i, item := range result.Items {
		var price, cost int64
		err := s.db.QueryRowContext(ctx,
			`SELECT unit_price, unit_cost FROM catalog_items WHERE trade = ? AND name = ? AND unit = ? AND brand_model = ?`,
			item.Trade, item.Name, item.Unit, item.BrandModel).Scan(&price, &cost)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return QuoteBundleItems{}, fmt.Errorf("catalog price: %w", err)
		}
		if price != item.UnitPrice {
			result.Refreshed++
		}
		result.Items[i].UnitPrice = price
		if cost > 0 {
			result.Items[i].UnitCost = cost
		}
	}
	return result, nil
}

func (s *Store) getQuoteBundle(ctx context.Context, id int64) (QuoteBundle, error) {
	row := s.db.QueryRowContext(ctx, `SELECT id, name, items, updated_at FROM quote_bundles WHERE id = ?`, id)
	bundle, err := scanQuoteBundle(row)
	if err != nil {
		return QuoteBundle{}, notFoundIfNoRows(err)
	}
	return bundle, nil
}

func scanQuoteBundle(row rowScanner) (QuoteBundle, error) {
	var bundle QuoteBundle
	var items, updatedAt string
	if err := row.Scan(&bundle.ID, &bundle.Name, &items, &updatedAt); err != nil {
		return QuoteBundle{}, err
	}
	if err := json.Unmarshal([]byte(items), &bundle.Items); err != nil {
		return QuoteBundle{}, fmt.Errorf("decode bundle items: %w", err)
	}
	bundle.Total = domain.Total(bundle.Items)
	bundle.UpdatedAt = mustParseTime(updatedAt)
	return bundle, nil
}
