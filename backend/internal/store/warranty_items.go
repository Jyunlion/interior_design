package store

import (
	"context"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxWarrantyItems      = 20
	maxWarrantyTradeRunes = 20
	maxWarrantyNoteRunes  = 100
)

type WarrantyItemInput struct {
	Trade  string `json:"trade"`
	Months int    `json:"months"`
	Note   string `json:"note"`
}

type WarrantyItem struct {
	WarrantyItemInput
	Warranty *domain.Warranty `json:"warranty"`
}

func (input WarrantyItemInput) normalized() (WarrantyItemInput, error) {
	input.Trade = strings.TrimSpace(input.Trade)
	input.Note = strings.TrimSpace(input.Note)
	if input.Trade == "" {
		return input, fmt.Errorf("%w: warranty item trade is required", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Trade) > maxWarrantyTradeRunes {
		return input, fmt.Errorf("%w: warranty item trade must be at most 20 characters", ErrInvalid)
	}
	if input.Months < 1 || input.Months > domain.MaxWarrantyMonths {
		return input, fmt.Errorf("%w: warranty months must be between 1 and 120", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Note) > maxWarrantyNoteRunes {
		return input, fmt.Errorf("%w: warranty item note must be at most 100 characters", ErrInvalid)
	}
	return input, nil
}

func normalizeWarrantyItems(inputs []WarrantyItemInput) ([]WarrantyItemInput, error) {
	if len(inputs) > maxWarrantyItems {
		return nil, fmt.Errorf("%w: at most 20 warranty items", ErrInvalid)
	}
	seen := map[string]bool{}
	result := make([]WarrantyItemInput, 0, len(inputs))
	for _, input := range inputs {
		item, err := input.normalized()
		if err != nil {
			return nil, err
		}
		if seen[item.Trade] {
			return nil, fmt.Errorf("%w: warranty item trade is duplicated", ErrInvalid)
		}
		seen[item.Trade] = true
		result = append(result, item)
	}
	return result, nil
}

func (s *Store) ListWarrantyItems(ctx context.Context, caseID int64) ([]WarrantyItem, error) {
	c, err := s.GetCase(ctx, caseID)
	if err != nil {
		return nil, err
	}
	items, err := s.listWarrantyItems(ctx, oneCase(caseID), map[int64]Case{caseID: c})
	return items.of(caseID), err
}

func (s *Store) listWarrantyItems(ctx context.Context, scope caseScope, cases map[int64]Case) (byCase[WarrantyItem], error) {
	where, args := scope.filter("case_id")
	rows, err := s.db.QueryContext(ctx,
		`SELECT case_id, trade, months, note FROM case_warranty_items WHERE `+where+` ORDER BY position, id`, args...)
	if err != nil {
		return nil, fmt.Errorf("list warranty items: %w", err)
	}
	defer func() { _ = rows.Close() }()
	now := s.Now()
	items := byCase[WarrantyItem]{}
	for rows.Next() {
		var caseID int64
		var item WarrantyItem
		if err := rows.Scan(&caseID, &item.Trade, &item.Months, &item.Note); err != nil {
			return nil, fmt.Errorf("scan warranty item: %w", err)
		}
		item.Warranty = warrantyFor(cases[caseID], item.Months, now)
		items.add(caseID, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate warranty items: %w", err)
	}
	return items, nil
}

func (s *Store) ReplaceWarrantyItems(ctx context.Context, caseID int64, inputs []WarrantyItemInput) ([]WarrantyItem, error) {
	items, err := normalizeWarrantyItems(inputs)
	if err != nil {
		return nil, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM case_warranty_items WHERE case_id = ?`, caseID); err != nil {
			return fmt.Errorf("clear warranty items: %w", err)
		}
		for position, item := range items {
			if _, err := tx.ExecContext(ctx,
				`INSERT INTO case_warranty_items (case_id, position, trade, months, note) VALUES (?, ?, ?, ?, ?)`,
				caseID, position, item.Trade, item.Months, item.Note); err != nil {
				return fmt.Errorf("insert warranty item: %w", err)
			}
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return nil, err
	}
	return s.ListWarrantyItems(ctx, caseID)
}
