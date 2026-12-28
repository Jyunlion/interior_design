package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"
)

const (
	catalogAdjustmentsKept    = 20
	catalogAdjustmentUndoable = 7 * 24 * time.Hour
)

var errAdjustmentUndone = fmt.Errorf("%w: this price adjustment is already undone", ErrContentChanged)

type CatalogAdjustment struct {
	ID         int64     `json:"id"`
	AdjustedAt time.Time `json:"adjustedAt"`
	Items      int       `json:"items"`
	Prices     bool      `json:"prices"`
	Costs      bool      `json:"costs"`
}

type LastCatalogAdjustment struct {
	Last *CatalogAdjustment `json:"last"`
}

type UndoneCatalogAdjustment struct {
	Restored []CatalogPriceChange `json:"restored"`
	Kept     []string             `json:"kept"`
}

type adjustedCatalogPrice struct {
	CatalogPriceChange
	PriceSetAt string `json:"priceSetAt"`
	CostSetAt  string `json:"costSetAt"`
}

func (p adjustedCatalogPrice) movedPrice() bool { return p.NewPrice != p.OldPrice }

func (p adjustedCatalogPrice) movedCost() bool { return p.NewCost != p.OldCost }

func (p adjustedCatalogPrice) untouchedSince(adjustedAt string, now CatalogPriceChange) bool {
	return now.OldPrice == p.NewPrice && now.OldCost == p.NewCost &&
		(!p.movedPrice() || now.priceSetAt == adjustedAt) && (!p.movedCost() || now.costSetAt == adjustedAt)
}

func rememberCatalogAdjustment(ctx context.Context, tx *Tx, now string, changes []CatalogPriceChange) error {
	adjusted := make([]adjustedCatalogPrice, len(changes))
	for i, change := range changes {
		adjusted[i] = adjustedCatalogPrice{CatalogPriceChange: change, PriceSetAt: change.priceSetAt, CostSetAt: change.costSetAt}
	}
	encoded, err := json.Marshal(adjusted)
	if err != nil {
		return fmt.Errorf("encode catalog adjustment: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO catalog_adjustments (adjusted_at, changes) VALUES (?, ?)`, now, string(encoded)); err != nil {
		return fmt.Errorf("remember catalog adjustment: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM catalog_adjustments WHERE id NOT IN (SELECT id FROM catalog_adjustments ORDER BY id DESC LIMIT ?)`, catalogAdjustmentsKept); err != nil {
		return fmt.Errorf("drop old catalog adjustments: %w", err)
	}
	return nil
}

func scanCatalogAdjustment(row rowScanner) (id int64, adjustedAt string, changes []adjustedCatalogPrice, err error) {
	var encoded string
	if err := row.Scan(&id, &adjustedAt, &encoded); err != nil {
		return 0, "", nil, err
	}
	if err := json.Unmarshal([]byte(encoded), &changes); err != nil {
		return 0, "", nil, fmt.Errorf("decode catalog adjustment: %w", err)
	}
	return id, adjustedAt, changes, nil
}

func (s *Store) LastCatalogAdjustment(ctx context.Context) (LastCatalogAdjustment, error) {
	id, adjustedAt, changes, err := scanCatalogAdjustment(s.db.QueryRowContext(ctx,
		`SELECT id, adjusted_at, changes FROM catalog_adjustments WHERE undone_at = '' AND adjusted_at >= ? ORDER BY id DESC LIMIT 1`, formatTime(s.Now().Add(-catalogAdjustmentUndoable))))
	if errors.Is(err, sql.ErrNoRows) {
		return LastCatalogAdjustment{}, nil
	}
	if err != nil {
		return LastCatalogAdjustment{}, fmt.Errorf("last catalog adjustment: %w", err)
	}
	return LastCatalogAdjustment{Last: &CatalogAdjustment{
		ID: id, AdjustedAt: mustParseTime(adjustedAt), Items: len(changes),
		Prices: slices.ContainsFunc(changes, adjustedCatalogPrice.movedPrice), Costs: slices.ContainsFunc(changes, adjustedCatalogPrice.movedCost),
	}}, nil
}

func (s *Store) UndoCatalogAdjustment(ctx context.Context, id int64) (UndoneCatalogAdjustment, error) {
	undone := UndoneCatalogAdjustment{Restored: []CatalogPriceChange{}, Kept: []string{}}
	err := s.inTx(ctx, func(tx *Tx) error {
		_, adjustedAt, changes, err := scanCatalogAdjustment(tx.QueryRowContext(ctx, `SELECT id, adjusted_at, changes FROM catalog_adjustments WHERE id = ? FOR UPDATE`, id))
		if err != nil {
			return notFoundIfNoRows(err)
		}
		now := s.timestamp()
		marked, err := tx.ExecContext(ctx, `UPDATE catalog_adjustments SET undone_at = ? WHERE id = ? AND undone_at = ''`, now, id)
		if err != nil {
			return fmt.Errorf("mark catalog adjustment undone: %w", err)
		}
		if count, _ := marked.RowsAffected(); count == 0 {
			return errAdjustmentUndone
		}
		rows, err := loadCatalogPrices(ctx, tx, " FOR UPDATE")
		if err != nil {
			return err
		}
		for _, change := range changes {
			at := slices.IndexFunc(rows, func(row CatalogPriceChange) bool { return row.ID == change.ID })
			if at < 0 || !change.untouchedSince(adjustedAt, rows[at]) {
				undone.Kept = append(undone.Kept, change.Name)
				continue
			}
			if _, err := tx.ExecContext(ctx, `UPDATE catalog_items SET unit_price = ?, unit_cost = ?, price_set_at = ?, cost_set_at = ?, updated_at = ? WHERE id = ?`,
				change.OldPrice, change.OldCost, setBack(change.movedPrice(), change.PriceSetAt, rows[at].priceSetAt), setBack(change.movedCost(), change.CostSetAt, rows[at].costSetAt), now, change.ID); err != nil {
				return fmt.Errorf("restore catalog price: %w", err)
			}
			restored := rows[at]
			restored.NewPrice, restored.NewCost = change.OldPrice, change.OldCost
			undone.Restored = append(undone.Restored, restored)
		}
		return nil
	})
	if err != nil {
		return UndoneCatalogAdjustment{}, err
	}
	return undone, nil
}

func setBack(moved bool, before, current string) string {
	if moved {
		return before
	}
	return current
}
