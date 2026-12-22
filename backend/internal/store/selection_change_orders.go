package store

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	selectionChangeTitleRunes = 30
	selectionChangeReason     = "業主確認的選材和原報價有價差：\n%s"
)

type SelectionChangeOrderInput struct {
	SelectionIDs []int64 `json:"selectionIds"`
}

type SelectionPriceSettledInput struct {
	SelectionIDs []int64 `json:"selectionIds"`
	Settled      bool    `json:"settled"`
}

func (s *Store) SetSelectionPricesSettled(ctx context.Context, caseID int64, input SelectionPriceSettledInput) ([]Selection, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		now := s.timestamp()
		settledAt := sql.NullString{String: now, Valid: input.Settled}
		result, err := tx.ExecContext(ctx,
			`UPDATE material_selections SET price_settled_at = ? WHERE id = ANY(?) AND case_id = ? AND status = ? AND price_delta <> 0 AND change_order_id IS NULL`,
			settledAt, input.SelectionIDs, caseID, SelectionConfirmed)
		if err != nil {
			return fmt.Errorf("settle selection prices: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 || int(affected) != len(input.SelectionIDs) {
			return fmt.Errorf("%w: only a confirmed price difference without a change order can be settled", ErrWrongState)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return nil, err
	}
	return s.ListSelections(ctx, caseID)
}

func (s *Store) CreateSelectionChangeOrder(ctx context.Context, caseID int64, input SelectionChangeOrderInput) (ChangeOrder, error) {
	var orderID int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		selections, err := lockSelections(ctx, tx, caseID)
		if err != nil {
			return err
		}
		chosen, existing, err := pricedSelections(selections, input.SelectionIDs)
		if err != nil {
			return err
		}
		if existing != 0 {
			orderID = existing
			return nil
		}
		order, err := selectionChangeOrderInput(chosen).normalized()
		if err != nil {
			return err
		}
		now := s.timestamp()
		if orderID, err = insertChangeOrder(ctx, tx, caseID, order, now); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE material_selections SET change_order_id = ? WHERE id = ANY(?)`, orderID, selectionIDs(chosen)); err != nil {
			return fmt.Errorf("link change order to selections: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return ChangeOrder{}, err
	}
	return s.loadChangeOrder(ctx, orderID)
}

func lockSelections(ctx context.Context, tx *Tx, caseID int64) ([]Selection, error) {
	selections := []Selection{}
	err := eachRow(ctx, tx, "selections to price", `SELECT `+selectionColumns+` FROM material_selections WHERE case_id = ? ORDER BY id FOR UPDATE`, []any{caseID},
		func(row rowScanner) error {
			selection, err := scanSelection(row)
			if err != nil {
				return fmt.Errorf("scan selection to price: %w", err)
			}
			selections = append(selections, selection)
			return nil
		})
	return selections, err
}

func pricedSelections(selections []Selection, ids []int64) (chosen []Selection, existingOrder int64, err error) {
	places := selectionProgressByPlace(selections)
	linked := map[int64]int{}
	for _, selection := range selections {
		if !slices.Contains(ids, selection.ID) {
			continue
		}
		chosen = append(chosen, selection)
		if selection.ChangeOrderID != nil {
			linked[*selection.ChangeOrderID]++
			continue
		}
		progress := places[selection.place()]
		current := progress.confirmed != nil && progress.confirmed.ID == selection.ID && !progress.undecided()
		if !current || selection.PriceDelta == nil || *selection.PriceDelta == 0 {
			return nil, 0, fmt.Errorf("%w: only a confirmed price difference can be billed", ErrWrongState)
		}
	}
	if len(chosen) == 0 || slices.ContainsFunc(ids, func(id int64) bool { return !slices.Contains(selectionIDs(chosen), id) }) {
		return nil, 0, ErrNotFound
	}
	for orderID, count := range linked {
		if count == len(chosen) {
			return chosen, orderID, nil
		}
		return nil, 0, fmt.Errorf("%w: a selection is already in a change order", ErrWrongState)
	}
	return chosen, 0, nil
}

func selectionIDs(selections []Selection) []int64 {
	ids := make([]int64, len(selections))
	for i, selection := range selections {
		ids[i] = selection.ID
	}
	return ids
}

func selectionChangeOrderInput(selections []Selection) ChangeOrderInput {
	items := make([]domain.LineItem, len(selections))
	lines := make([]string, len(selections))
	for i, selection := range selections {
		label := strings.TrimSpace(selection.Location + " " + selection.Item)
		quantity, price := int64(1000), *selection.PriceDelta
		if price < 0 {
			quantity, price = -quantity, -price
		}
		items[i] = domain.LineItem{Trade: selection.Trade, Name: label + " 選材價差", Unit: "式", QuantityMilli: quantity, UnitPrice: price, BrandModel: selection.Spec}
		lines[i] = label + "：" + selection.Spec
	}
	title := fmt.Sprintf("選材價差 %d 項", len(selections))
	if len(selections) == 1 {
		title = truncateRunes(items[0].Name, selectionChangeTitleRunes)
	}
	return ChangeOrderInput{Title: title, Reason: fmt.Sprintf(selectionChangeReason, strings.Join(lines, "\n")), Items: items, PhotoIDs: []int64{}}
}
