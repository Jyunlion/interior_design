package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	selectionChangeTitleRunes = 30
	selectionReasonHeading    = "業主確認的選材和原報價有價差："
	inPersonReasonHeading     = "見面選定的選材和原報價有價差："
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
			`UPDATE material_selections SET price_settled_at = ? WHERE id = ANY(?) AND case_id = ? AND status = ? AND price_delta <> `+coveredPriceOf("material_selections")+` AND change_order_id IS NULL`,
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
		if orderID, err = fillSelectionDraft(ctx, tx, caseID, selections, order, now); err != nil {
			return err
		}
		if err := billSelectionLines(ctx, tx, orderID, selections, order.Items); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return ChangeOrder{}, err
	}
	return s.loadChangeOrder(ctx, orderID)
}

func fillSelectionDraft(ctx context.Context, tx *Tx, caseID int64, selections []Selection, input ChangeOrderInput, now string) (int64, error) {
	empty, err := scanChangeOrder(tx.QueryRowContext(ctx, `SELECT `+changeOrderColumns+` FROM change_orders
		WHERE case_id = ? AND from_selections AND status = ? AND NOT EXISTS (SELECT 1 FROM line_items li WHERE li.owner_kind = ? AND li.owner_id = change_orders.id)
		ORDER BY number LIMIT 1 FOR UPDATE`, caseID, ChangeOrderDraft, ownerChangeOrder))
	if errors.Is(err, sql.ErrNoRows) {
		id, err := insertChangeOrder(ctx, tx, caseID, input, now)
		if err != nil {
			return 0, err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE change_orders SET from_selections = TRUE WHERE id = ?`, id); err != nil {
			return 0, fmt.Errorf("mark change order made from selections: %w", err)
		}
		return id, nil
	}
	if err != nil {
		return 0, fmt.Errorf("find empty selection draft: %w", err)
	}
	if err := replaceItems(ctx, tx, ownerChangeOrder, empty.ID, input.Items); err != nil {
		return 0, err
	}
	if err := applyChangeOrderAmounts(ctx, tx, caseID, empty.ID, input.Items); err != nil {
		return 0, err
	}
	title, reason := empty.Title, strings.TrimSpace(ownReason(empty.Reason, selections)+"\n"+input.Reason)
	if empty.hasGeneratedTitle(selections) {
		title = input.Title
	}
	if _, err := tx.ExecContext(ctx, `UPDATE change_orders SET title = ?, reason = ?, parked_at = NULL WHERE id = ?`, title, reason, empty.ID); err != nil {
		return 0, fmt.Errorf("refill selection draft: %w", err)
	}
	return empty.ID, nil
}

var countedSelectionTitle = regexp.MustCompile(`^選材價差 \d+ 項$`)

func (o ChangeOrder) hasGeneratedTitle(selections []Selection) bool {
	return countedSelectionTitle.MatchString(o.Title) || slices.ContainsFunc(selections, func(selection Selection) bool {
		return o.Title == selectionLineTitle(selection.Location, selection.Item)
	})
}

func ownReason(reason string, selections []Selection) string {
	generated := []string{selectionReasonHeading, inPersonReasonHeading}
	for _, selection := range selections {
		generated = append(generated, selectionReasonLine(selection), selection.chosenLine())
	}
	return strings.TrimSpace(strings.Join(slices.DeleteFunc(strings.Split(reason, "\n"), func(line string) bool { return slices.Contains(generated, line) }), "\n"))
}

func selectionLineTitle(location, item string) string {
	return truncateRunes(selectionLineName(location, item), selectionChangeTitleRunes)
}

func selectionLineName(location, item string) string {
	return strings.TrimSpace(location+" "+item) + " 選材價差"
}

func selectionSpace(location string) (space, place string) {
	space = domain.ItemSpace(location)
	if space == "" || tooLong(space, maxListSpaceRunes) {
		return "", location
	}
	return space, ""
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
	markReplacedSpecs(selections)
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
		current := progress.confirmed != nil && progress.confirmed.ID == selection.ID && !progress.hasDraft && !progress.undecided()
		if !current || selection.priceOwed() == 0 {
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
		quantity, unit, price := selection.owedLine()
		space, place := selectionSpace(selection.Location)
		items[i] = domain.LineItem{Trade: selection.Trade, Space: space, Name: selectionLineName(place, selection.Item), Unit: unit, QuantityMilli: quantity, UnitPrice: price, BrandModel: selection.Spec, SelectionID: selection.ID}
		lines[i] = selectionReasonLine(selection)
	}
	heading := selectionReasonHeading
	if slices.ContainsFunc(selections, func(selection Selection) bool { return selection.InPersonAt != nil }) {
		heading = inPersonReasonHeading
	}
	title := fmt.Sprintf("選材價差 %d 項", len(selections))
	if len(selections) == 1 {
		title = selectionLineTitle(selections[0].Location, selections[0].Item)
	}
	return ChangeOrderInput{Title: title, Reason: heading + "\n" + strings.Join(lines, "\n"), Items: items, PhotoIDs: []int64{}}
}

func selectionReasonLine(selection Selection) string {
	if selection.replacedSpec == "" {
		return selection.chosenLine()
	}
	return selection.placeName() + "：原本 " + selection.replacedSpec + "，改成 " + selection.Spec
}

func (s Selection) chosenLine() string {
	return s.placeName() + "：" + s.Spec
}

func (s Selection) owedLine() (quantityMilli int64, unit string, price int64) {
	owed, sign := s.priceOwed(), int64(1)
	if owed < 0 {
		owed, sign = -owed, -1
	}
	if s.QuantityMilli > 0 {
		each := domain.LineItem{QuantityMilli: s.QuantityMilli, UnitPrice: (owed*1000 + s.QuantityMilli/2) / s.QuantityMilli}
		if each.Amount() == owed {
			return sign * s.QuantityMilli, s.Unit, each.UnitPrice
		}
	}
	return sign * 1000, "式", owed
}

func lockSelectionsOfOrder(ctx context.Context, tx *Tx, orderID int64) ([]Selection, error) {
	var caseID int64
	if err := tx.QueryRowContext(ctx, `SELECT case_id FROM change_orders WHERE id = ?`, orderID).Scan(&caseID); err != nil {
		return nil, notFoundIfNoRows(err)
	}
	return lockSelections(ctx, tx, caseID)
}

func billedIn(selections []Selection, orderID int64) []Selection {
	billed := []Selection{}
	for _, selection := range selections {
		if selection.ChangeOrderID != nil && *selection.ChangeOrderID == orderID {
			billed = append(billed, selection)
		}
	}
	return billed
}

func billSelectionLines(ctx context.Context, tx *Tx, orderID int64, selections []Selection, items []domain.LineItem) error {
	kept, added := []int64{}, []int64{}
	billed := selectionIDs(billedIn(selections, orderID))
	for _, item := range items {
		switch id := item.SelectionID; {
		case id == 0:
		case slices.Contains(billed, id):
			kept = append(kept, id)
		default:
			added = append(added, id)
		}
	}
	if len(added) > 0 {
		_, otherOrder, err := pricedSelections(selections, added)
		if err != nil || otherOrder != 0 {
			return fmt.Errorf("%w: a selection line no longer matches the client's answer", ErrWrongState)
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE material_selections SET change_order_id = NULL WHERE change_order_id = ? AND NOT id = ANY(?)`, orderID, kept); err != nil {
		return fmt.Errorf("release selections from change order: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE material_selections SET change_order_id = ?, price_settled_at = NULL WHERE id = ANY(?)`, orderID, added); err != nil {
		return fmt.Errorf("link change order to selections: %w", err)
	}
	return nil
}

func (s *Store) dropSelectionFromDraft(ctx context.Context, tx *Tx, orderID int64, dropped Selection, selections []Selection) error {
	order, err := scanChangeOrder(tx.QueryRowContext(ctx, `SELECT `+changeOrderColumns+` FROM change_orders WHERE id = ?`, orderID))
	if err != nil {
		return fmt.Errorf("load draft of taken back selection: %w", err)
	}
	items, err := loadItems(ctx, tx, ownerChangeOrder, orderID)
	if err != nil {
		return err
	}
	items = slices.DeleteFunc(items, func(item domain.LineItem) bool { return item.SelectionID == dropped.ID })
	if err := replaceItems(ctx, tx, ownerChangeOrder, orderID, items); err != nil {
		return err
	}
	if err := applyChangeOrderAmounts(ctx, tx, dropped.CaseID, orderID, items); err != nil {
		return err
	}
	billed := billedIn(selections, orderID)
	left := slices.DeleteFunc(slices.Clone(billed), func(selection Selection) bool { return selection.ID == dropped.ID })
	title := order.Title
	if len(left) > 0 && title == selectionChangeOrderInput(billed).Title {
		title = selectionChangeOrderInput(left).Title
	}
	reason := strings.Join(slices.DeleteFunc(strings.Split(order.Reason, "\n"), func(line string) bool { return line == selectionReasonLine(dropped) || line == dropped.chosenLine() }), "\n")
	if reason == selectionReasonHeading || reason == inPersonReasonHeading {
		reason = ""
	}
	if len(items) == 0 && reason == "" {
		untouched, err := untouchedSelectionDraft(ctx, tx, order, selections)
		if err != nil {
			return err
		}
		if untouched {
			return deleteDraftChangeOrder(ctx, tx, dropped.CaseID, orderID, selections)
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE change_orders SET title = ?, reason = ? WHERE id = ?`, title, reason, orderID); err != nil {
		return fmt.Errorf("rewrite draft of taken back selection: %w", err)
	}
	return billSelectionLines(ctx, tx, orderID, selections, items)
}

func untouchedSelectionDraft(ctx context.Context, tx *Tx, order ChangeOrder, selections []Selection) (bool, error) {
	if !order.hasGeneratedTitle(selections) || order.ExtraDays != 0 || order.ReplyDays != 0 {
		return false, nil
	}
	var untouched bool
	err := tx.QueryRowContext(ctx, `SELECT from_selections AND NOT EXISTS (SELECT 1 FROM photos WHERE change_order_id = change_orders.id) FROM change_orders WHERE id = ?`, order.ID).Scan(&untouched)
	if err != nil {
		return false, fmt.Errorf("check what the designer added to a draft: %w", err)
	}
	return untouched, nil
}
