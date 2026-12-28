package store

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type SelectionQuoted struct {
	QuoteID int64  `json:"quoteId"`
	Version int64  `json:"version"`
	Signed  bool   `json:"signed,omitempty"`
	Delta   int64  `json:"delta"`
	Line    string `json:"line"`
	OwnLine bool   `json:"ownLine,omitempty"`
}

func quotedLineOf(selection string) string {
	return strings.ReplaceAll(`(SELECT CAST(json_build_object('quoteId', q.id, 'version', q.version, 'signed', q.status = '`+string(QuoteConfirmed)+`', 'delta', li.selection_delta, 'line', li.name, 'ownLine', li.selection_unit_delta = 0) AS TEXT)
		FROM line_items li JOIN quotes q ON li.owner_kind = '`+string(ownerQuote)+`' AND q.id = li.owner_id
		WHERE li.selection_id = @.id AND li.selection_delta <> 0 AND q.case_id = @.case_id
			AND NOT EXISTS (SELECT 1 FROM quotes later WHERE later.case_id = q.case_id AND later.version > q.version) LIMIT 1)`, "@", selection)
}

func selectionUnaskedOf(selection string) string {
	return strings.ReplaceAll(`(@.status = '`+string(SelectionDraft)+`' AND COALESCE(@.asked_at, '') = '' AND NOT EXISTS (SELECT 1 FROM share_links l
		WHERE l.kind = '`+string(ShareSelections)+`' AND l.target_id = @.case_id AND l.revoked_at IS NULL
			AND (l.last_opened_at >= @.created_at OR @.asked_at IS NULL AND l.sent_at >= @.created_at)))`, "@", selection)
}

func askAllSelections(ctx context.Context, tx *Tx, caseID int64, now string) error {
	if _, err := tx.ExecContext(ctx, `UPDATE material_selections SET asked_at = ? WHERE case_id = ? AND status = ?`, now, caseID, SelectionDraft); err != nil {
		return fmt.Errorf("record that the client was asked to choose: %w", err)
	}
	return nil
}

type SelectionsAskedInput struct {
	SelectionIDs []int64 `json:"selectionIds"`
}

func (s *Store) RecordSelectionAsked(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		caseID, err := unansweredSelectionCase(ctx, tx, id)
		if err != nil {
			return err
		}
		return s.askSelections(ctx, tx, caseID, []int64{id})
	})
}

func (s *Store) RecordSelectionsAsked(ctx context.Context, caseID int64, input SelectionsAskedInput) error {
	if len(input.SelectionIDs) == 0 || len(input.SelectionIDs) > maxSelectionOrders {
		return fmt.Errorf("%w: say which selections the client was asked about", ErrInvalid)
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if err := lockCase(ctx, tx, caseID); err != nil {
			return err
		}
		return s.askSelections(ctx, tx, caseID, input.SelectionIDs)
	})
}

func (s *Store) askSelections(ctx context.Context, tx *Tx, caseID int64, ids []int64) error {
	now := s.timestamp()
	for _, step := range []struct {
		statement string
		args      []any
	}{
		{`UPDATE material_selections SET asked_at = '' WHERE case_id = ? AND asked_at IS NULL AND ` + selectionUnaskedOf("material_selections"), []any{caseID}},
		{`UPDATE material_selections s SET asked_at = ? WHERE s.case_id = ? AND s.status = ? AND EXISTS (SELECT 1 FROM material_selections other WHERE ` + selectionSamePlace + ` AND other.id = ANY(?))`, []any{now, caseID, SelectionDraft, ids}},
		{`UPDATE share_links SET sent_at = COALESCE(sent_at, ?) WHERE kind = ? AND target_id = ? AND revoked_at IS NULL`, []any{now, ShareSelections, caseID}},
	} {
		if _, err := tx.ExecContext(ctx, step.statement, step.args...); err != nil {
			return fmt.Errorf("record which selections the client was asked about: %w", err)
		}
	}
	return touchCase(ctx, tx, caseID, now)
}

func quotedSelectionIDs(items []domain.LineItem) []int64 {
	ids := []int64{}
	for _, item := range items {
		if item.SelectionDelta != 0 && item.SelectionID != 0 {
			ids = append(ids, item.SelectionID)
		}
	}
	return ids
}

func without(ids, removed []int64) []int64 {
	return slices.DeleteFunc(slices.Clone(ids), func(id int64) bool { return slices.Contains(removed, id) })
}

func (s *Store) placeSelectionPrices(ctx context.Context, tx *Tx, caseID, quoteID int64, items []domain.LineItem) ([]domain.LineItem, error) {
	saved, err := loadItems(ctx, tx, ownerQuote, quoteID)
	if err != nil {
		return nil, err
	}
	before, after := quotedSelectionIDs(saved), quotedSelectionIDs(items)
	if len(before)+len(after) == 0 {
		return items, nil
	}
	if len(slices.Compact(slices.Sorted(slices.Values(after)))) != len(after) {
		return nil, fmt.Errorf("%w: a selection is in the quote twice", ErrInvalid)
	}
	selections, err := lockSelections(ctx, tx, caseID)
	if err != nil {
		return nil, err
	}
	known := selectionIDs(selections)
	items = slices.Clone(items)
	for i, item := range items {
		if item.SelectionID != 0 && !slices.Contains(known, item.SelectionID) {
			items[i] = item.WithoutSelection()
		}
	}
	added := without(quotedSelectionIDs(items), before)
	if err := ensureQuotable(ctx, tx, caseID, selections, added); err != nil {
		return nil, err
	}
	s.moveSelectionPrices(tx, before, quotedSelectionIDs(items))
	return items, nil
}

func ensureQuotable(ctx context.Context, tx *Tx, caseID int64, selections []Selection, added []int64) error {
	if len(added) == 0 {
		return nil
	}
	var signed bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM quotes WHERE case_id = ? AND status = ?)`, caseID, QuoteConfirmed).Scan(&signed); err != nil {
		return fmt.Errorf("find a signed quote: %w", err)
	}
	places := selectionProgressByPlace(selections)
	for _, selection := range selections {
		if !slices.Contains(added, selection.ID) {
			continue
		}
		progress := places[selection.place()]
		current := progress.confirmed != nil && progress.confirmed.ID == selection.ID && !progress.undecided()
		if signed || !current || selection.ClientBuys || selection.ChangeOrderID != nil {
			return fmt.Errorf("%w: only the client's current choice can go into an unsigned quote", ErrWrongState)
		}
	}
	return nil
}

func (s *Store) moveSelectionPrices(tx *Tx, before, after []int64) {
	now := s.timestamp()
	if removed := without(before, after); len(removed) > 0 {
		tx.later(`UPDATE material_selections SET price_settled_at = NULL WHERE id = ANY(?)`, removed)
	}
	if added := without(after, before); len(added) > 0 {
		tx.later(`UPDATE material_selections SET price_settled_at = ?, quoted_at = ? WHERE id = ANY(?)`, now, now, added)
	}
}

func (s *Store) restoreSelectionPrices(ctx context.Context, tx *Tx, droppedID, restoredID int64) error {
	dropped, err := loadItems(ctx, tx, ownerQuote, droppedID)
	if err != nil {
		return err
	}
	restored, err := loadItems(ctx, tx, ownerQuote, restoredID)
	if err != nil {
		return err
	}
	s.moveSelectionPrices(tx, quotedSelectionIDs(dropped), quotedSelectionIDs(restored))
	return nil
}
