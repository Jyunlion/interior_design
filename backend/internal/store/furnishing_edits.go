package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxFurnishingWishes     = 150
	maxFurnishingsAddedOnce = 30
	maxFurnishingSpaceRunes = 60
	maxFurnishingNameRunes  = 100
	maxFurnishingBudget     = 100_000_000
)

type FurnishingsAddInput struct {
	Space      string   `json:"space"`
	Names      []string `json:"names"`
	ClientBuys bool     `json:"clientBuys"`
}

type FurnishingRef struct {
	Space       string `json:"space"`
	Name        string `json:"name"`
	SelectionID int64  `json:"selectionId"`
	ItemID      int64  `json:"itemId"`
}

type FurnishingInput struct {
	FurnishingRef
	ClientBuys bool  `json:"clientBuys"`
	Budget     int64 `json:"budget"`
}

var chosenSpecOfItem = `COALESCE((SELECT s.spec FROM material_selections linked JOIN material_selections s ON ` + samePlace("s", "linked") + `
	WHERE linked.id = client_supplied_items.selection_id AND s.status = '` + string(SelectionConfirmed) + `' AND NOT ` + selectionAnsweredAfter + ` LIMIT 1), '')`

func clientBuysOf(selection string) string {
	return `EXISTS (SELECT 1 FROM client_supplied_items theirs JOIN material_selections linked ON linked.id = theirs.selection_id
		WHERE theirs.case_id = ` + selection + `.case_id AND ` + samePlace("linked", selection) + `)`
}

func validFurnishingBudget(budget int64) bool {
	return budget >= 0 && budget <= maxFurnishingBudget
}

func keepClientItemOfPlace(ctx context.Context, tx *Tx, selectionID int64) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE client_supplied_items SET selection_id = (SELECT MAX(other.id) FROM material_selections s JOIN material_selections other ON `+selectionSamePlace+` AND other.id <> s.id WHERE s.id = ?)
		 WHERE selection_id = ?`, selectionID, selectionID); err != nil {
		return fmt.Errorf("point the client's item at the remaining options: %w", err)
	}
	return nil
}

func (ref FurnishingRef) normalized() (FurnishingRef, error) {
	ref.Space, ref.Name = strings.Join(strings.Fields(ref.Space), " "), strings.Join(strings.Fields(ref.Name), " ")
	if ref.Name == "" || tooLong(ref.Name, maxFurnishingNameRunes) || tooLong(ref.Space, maxFurnishingSpaceRunes) {
		return ref, fmt.Errorf("%w: a furnishing needs a short name and room", ErrInvalid)
	}
	return ref, nil
}

func (ref FurnishingRef) names(wish FurnishingWish) bool {
	return foldedText(wish.Space) == foldedText(ref.Space) && foldedText(wish.Name) == foldedText(ref.Name)
}

func (ref FurnishingRef) itemName() string {
	return truncateRunes(strings.TrimSpace(ref.Space+" "+ref.Name), maxClientItemNameRunes-1)
}

func (ref FurnishingRef) itemTrade() string {
	if domain.FurnishingFitOf("", ref.Name) == domain.FurnishingYes {
		return ""
	}
	return domain.FurnishingTrade
}

func changeFurnishingPlan(ctx context.Context, tx *Tx, caseID int64, change func([]FurnishingWish) ([]FurnishingWish, error)) error {
	var encoded string
	if err := tx.QueryRowContext(ctx, `SELECT furnishing_plan FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&encoded); err != nil {
		return notFoundIfNoRows(err)
	}
	wishes, err := parseFurnishingPlan(encoded)
	if err != nil {
		return err
	}
	if wishes, err = change(wishes); err != nil {
		return err
	}
	if len(wishes) > maxFurnishingWishes {
		return fmt.Errorf("%w: too many furnishings", ErrInvalid)
	}
	saved, err := json.Marshal(wishes)
	if err != nil {
		return fmt.Errorf("encode the furnishing plan: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE cases SET furnishing_plan = ? WHERE id = ?`, string(saved), caseID); err != nil {
		return fmt.Errorf("save the furnishing plan: %w", err)
	}
	return nil
}

func (s *Store) AddFurnishings(ctx context.Context, caseID int64, input FurnishingsAddInput, days FurnishingDays) error {
	if len(input.Names) == 0 || len(input.Names) > maxFurnishingsAddedOnce {
		return fmt.Errorf("%w: choose 1 to %d furnishings", ErrInvalid, maxFurnishingsAddedOnce)
	}
	refs := make([]FurnishingRef, len(input.Names))
	for i, name := range input.Names {
		var err error
		if refs[i], err = (FurnishingRef{Space: input.Space, Name: name}).normalized(); err != nil {
			return err
		}
	}
	return s.inTx(ctx, func(tx *Tx) error {
		err := changeFurnishingPlan(ctx, tx, caseID, func(wishes []FurnishingWish) ([]FurnishingWish, error) {
			for _, ref := range refs {
				if !input.ClientBuys && !slices.ContainsFunc(wishes, ref.names) {
					wishes = append(wishes, FurnishingWish{Space: ref.Space, Name: ref.Name})
				}
			}
			return wishes, nil
		})
		if err != nil {
			return err
		}
		if input.ClientBuys {
			for _, ref := range refs {
				if err := s.letClientBuy(ctx, tx, caseID, ref, 0, days); err != nil {
					return err
				}
			}
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func (s *Store) letClientBuy(ctx context.Context, tx *Tx, caseID int64, ref FurnishingRef, budget int64, days FurnishingDays) error {
	now := s.timestamp()
	neededBy, _ := days.of(domain.IsCurtain("", ref.Name))
	var selectionID any
	if ref.SelectionID != 0 {
		selectionID = ref.SelectionID
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO client_supplied_items (case_id, name, quantity, needed_by, trade, created_at, updated_at, budget, selection_id) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)`,
		caseID, ref.itemName(), neededBy, ref.itemTrade(), now, now, budget, selectionID); err != nil {
		return fmt.Errorf("list what the client buys: %w", err)
	}
	return nil
}

func (s *Store) ChangeFurnishing(ctx context.Context, caseID int64, input FurnishingInput, days FurnishingDays) error {
	ref, err := input.normalized()
	if err != nil {
		return err
	}
	if !validFurnishingBudget(input.Budget) {
		return fmt.Errorf("%w: the budget is out of range", ErrInvalid)
	}
	return s.inTx(ctx, func(tx *Tx) error {
		switch {
		case input.ClientBuys && ref.ItemID != 0:
			err = budgetClientItem(ctx, tx, caseID, ref.ItemID, input.Budget, s.timestamp())
		case input.ClientBuys:
			if err = ensureClientCanBuy(ctx, tx, caseID, ref.SelectionID); err == nil {
				err = changeFurnishingPlan(ctx, tx, caseID, ref.without)
			}
			if err == nil {
				err = s.letClientBuy(ctx, tx, caseID, ref, input.Budget, days)
			}
		default:
			if err = dropUnboughtItem(ctx, tx, caseID, ref.ItemID); err == nil {
				err = changeFurnishingPlan(ctx, tx, caseID, func(wishes []FurnishingWish) ([]FurnishingWish, error) {
					return ref.budgeted(wishes, input.Budget), nil
				})
			}
		}
		if err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func (ref FurnishingRef) without(wishes []FurnishingWish) ([]FurnishingWish, error) {
	return slices.DeleteFunc(wishes, ref.names), nil
}

func (ref FurnishingRef) budgeted(wishes []FurnishingWish, budget int64) []FurnishingWish {
	if at := slices.IndexFunc(wishes, ref.names); at >= 0 {
		wishes[at].Budget = budget
		return wishes
	}
	if budget == 0 && ref.SelectionID != 0 {
		return wishes
	}
	return append(wishes, FurnishingWish{Space: ref.Space, Name: ref.Name, Budget: budget})
}

func renameWish(ctx context.Context, tx *Tx, caseID int64, before, after FurnishingRef) error {
	if before == after {
		return nil
	}
	rooms, err := namedRooms(ctx, tx, caseID)
	if err != nil {
		return err
	}
	from, to := rooms.key(rooms.of(before.Space), before.Name), rooms.key(rooms.of(after.Space), after.Name)
	if from == to {
		return nil
	}
	var othersKeepTheName bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM material_selections WHERE case_id = ? AND location = ? AND item = ?)`, caseID, before.Space, before.Name).Scan(&othersKeepTheName); err != nil {
		return fmt.Errorf("find other options of a renamed selection: %w", err)
	}
	return changeFurnishingPlan(ctx, tx, caseID, func(wishes []FurnishingWish) ([]FurnishingWish, error) {
		at := func(key string) int {
			return slices.IndexFunc(wishes, func(wish FurnishingWish) bool { return rooms.key(rooms.of(wish.Space), wish.Name) == key })
		}
		old, taken := at(from), at(to)
		if old < 0 {
			return wishes, nil
		}
		renamed := FurnishingWish{Space: after.Space, Name: after.Name, Budget: wishes[old].Budget}
		switch {
		case taken >= 0 && wishes[taken].Budget == 0:
			wishes[taken].Budget = renamed.Budget
		case taken < 0 && othersKeepTheName && len(wishes) < maxFurnishingWishes:
			wishes = append(wishes, renamed)
		case taken < 0 && !othersKeepTheName:
			wishes[old] = renamed
			return wishes, nil
		}
		if !othersKeepTheName {
			wishes = slices.Delete(wishes, old, old+1)
		}
		return wishes, nil
	})
}

func namedRooms(ctx context.Context, tx *Tx, caseID int64) (*furnishingRooms, error) {
	measured := []Measurement{}
	err := eachRow(ctx, tx, "rooms of a case", `SELECT name FROM case_measurements WHERE case_id = ? ORDER BY position, id`, []any{caseID}, func(row rowScanner) error {
		var room Measurement
		err := row.Scan(&room.Name)
		measured = append(measured, room)
		return err
	})
	return newFurnishingRooms(measured), err
}

func letClientItemHaveOptions(ctx context.Context, tx *Tx, caseID, itemID, selectionID int64) error {
	result, err := tx.ExecContext(ctx, `UPDATE client_supplied_items SET selection_id = ? WHERE id = ? AND case_id = ? AND selection_id IS NULL AND status = ? AND NOT needs_size`,
		selectionID, itemID, caseID, ClientItemPending)
	if err != nil {
		return fmt.Errorf("give the client's item options: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return fmt.Errorf("%w: the client's item cannot take options any more", ErrWrongState)
	}
	return nil
}

func budgetClientItem(ctx context.Context, tx *Tx, caseID, itemID, budget int64, now string) error {
	result, err := tx.ExecContext(ctx, `UPDATE client_supplied_items SET budget = ?, updated_at = ? WHERE id = ? AND case_id = ?`, budget, now, itemID, caseID)
	if err != nil {
		return fmt.Errorf("budget a client item: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func ensureClientCanBuy(ctx context.Context, tx *Tx, caseID, selectionID int64) error {
	if selectionID == 0 {
		return nil
	}
	selections, err := lockSelections(ctx, tx, caseID)
	if err != nil {
		return err
	}
	ordered, err := ordersOfSelections(ctx, tx, caseID)
	if err != nil {
		return err
	}
	at := slices.IndexFunc(selections, func(selection Selection) bool { return selection.ID == selectionID })
	if at < 0 {
		return ErrNotFound
	}
	for _, selection := range selections {
		if selection.place() != selections[at].place() {
			continue
		}
		switch {
		case selection.ClientBuys:
			return fmt.Errorf("%w: the client already buys this selection", ErrWrongState)
		case ordered[selection.ID] != 0:
			return fmt.Errorf("%w: the selection is already ordered by the studio", ErrWrongState)
		case selection.Quoted != nil || selection.ChangeOrderID != nil:
			return fmt.Errorf("%w: the price of the selection is already billed to the client", ErrWrongState)
		}
	}
	return nil
}

func dropUnboughtItem(ctx context.Context, tx *Tx, caseID, itemID int64) error {
	if itemID == 0 {
		return nil
	}
	items, err := queryClientItemsIn(ctx, tx, `id = ? AND case_id = ?`, itemID, caseID)
	if err != nil {
		return err
	}
	if len(items) == 0 {
		return ErrNotFound
	}
	if items[0].Status != ClientItemPending || items[0].Size.At != nil || len(items[0].Size.PhotoIDs) > 0 {
		return fmt.Errorf("%w: the client already bought or answered about this item", ErrWrongState)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM client_supplied_items WHERE id = ?`, itemID); err != nil {
		return fmt.Errorf("take back what the client was to buy: %w", err)
	}
	return nil
}

func (s *Store) DropFurnishing(ctx context.Context, caseID int64, input FurnishingRef) error {
	ref, err := input.normalized()
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if ref.ItemID != 0 {
			if err := dropUnboughtItem(ctx, tx, caseID, ref.ItemID); err != nil {
				return err
			}
		}
		if err := changeFurnishingPlan(ctx, tx, caseID, ref.without); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func (s *Store) DateClientFurnishings(ctx context.Context, caseID int64, days FurnishingDays) error {
	if days.Placement == "" {
		return fmt.Errorf("%w: the placement day is not known yet", ErrWrongState)
	}
	found, err := s.FurnishingSources(ctx, caseID)
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		for _, room := range found.List(days).Rooms {
			for _, row := range room.Items {
				if row.ItemID != 0 && !row.State.ready() && row.On != "" && (row.NeededBy == "" || row.Late) {
					tx.later(`UPDATE client_supplied_items SET needed_by = ?, updated_at = ? WHERE id = ? AND case_id = ?`, row.On, now, row.ItemID, caseID)
				}
			}
		}
		return touchCase(ctx, tx, caseID, now)
	})
}
