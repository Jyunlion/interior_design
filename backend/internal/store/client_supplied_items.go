package store

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

type ClientItemStatus string

const (
	ClientItemPending   ClientItemStatus = "pending"
	ClientItemBought    ClientItemStatus = "bought"
	ClientItemDelivered ClientItemStatus = "delivered"

	ClientItemByClient   = "client"
	ClientItemByDesigner = "designer"

	ClientItemDueSoonDays = 3

	maxClientItemNameRunes  = 100
	maxClientItemSpecRunes  = 200
	maxClientItemTradeRunes = 30
	maxClientItemQuantity   = 9999
)

type ClientItemInput struct {
	Name     string           `json:"name"`
	Quantity int              `json:"quantity"`
	SpecNote string           `json:"specNote"`
	NeededBy string           `json:"neededBy"`
	Trade    string           `json:"trade"`
	Status   ClientItemStatus `json:"status,omitempty"`

	NeedsSize bool `json:"needsSize"`

	Budget *int64 `json:"budget,omitempty"`
}

type ClientItemStatusInput struct {
	Status ClientItemStatus `json:"status"`
}

type ClientItem struct {
	ID        int64            `json:"id"`
	CaseID    int64            `json:"caseId"`
	Name      string           `json:"name"`
	Quantity  int              `json:"quantity"`
	SpecNote  string           `json:"specNote"`
	NeededBy  string           `json:"neededBy"`
	Trade     string           `json:"trade"`
	Status    ClientItemStatus `json:"status"`
	StatusBy  string           `json:"statusBy"`
	StatusAt  *time.Time       `json:"statusAt"`
	CreatedAt time.Time        `json:"createdAt"`

	NeedsSize   bool           `json:"needsSize"`
	SizeAskedAt *time.Time     `json:"-"`
	Size        ClientItemSize `json:"size"`

	SelectionID int64  `json:"selectionId,omitempty"`
	ChosenSpec  string `json:"chosenSpec,omitempty"`
	Budget      int64  `json:"budget,omitempty"`
}

func (status ClientItemStatus) valid() bool {
	return status == ClientItemPending || status == ClientItemBought || status == ClientItemDelivered
}

func (item ClientItem) DueSoon(today string) bool {
	if item.Status == ClientItemDelivered || item.NeededBy == "" {
		return false
	}
	day, err := time.Parse(time.DateOnly, today)
	if err != nil {
		return false
	}
	return item.NeededBy <= day.AddDate(0, 0, ClientItemDueSoonDays).Format(time.DateOnly)
}

func (input ClientItemInput) normalized() (ClientItemInput, error) {
	input.Name = strings.TrimSpace(input.Name)
	input.SpecNote = strings.TrimSpace(input.SpecNote)
	input.NeededBy = strings.TrimSpace(input.NeededBy)
	input.Trade = strings.TrimSpace(input.Trade)
	if input.Name == "" {
		return input, fmt.Errorf("%w: client item name is required", ErrInvalid)
	}
	if input.Quantity < 1 || input.Quantity > maxClientItemQuantity {
		return input, fmt.Errorf("%w: client item quantity must be 1 to %d", ErrInvalid, maxClientItemQuantity)
	}
	if input.Status != "" && !input.Status.valid() {
		return input, fmt.Errorf("%w: unknown client item status", ErrInvalid)
	}
	if input.NeededBy != "" {
		if _, err := time.Parse(time.DateOnly, input.NeededBy); err != nil {
			return input, fmt.Errorf("%w: needed-by date must be YYYY-MM-DD", ErrInvalid)
		}
	}
	if input.Budget != nil && !validFurnishingBudget(*input.Budget) {
		return input, fmt.Errorf("%w: the budget is out of range", ErrInvalid)
	}
	limits := []struct {
		value, field string
		max          int
	}{
		{input.Name, "name", maxClientItemNameRunes},
		{input.SpecNote, "spec note", maxClientItemSpecRunes},
		{input.Trade, "trade", maxClientItemTradeRunes},
	}
	for _, limit := range limits {
		if utf8.RuneCountInString(limit.value) > limit.max {
			return input, fmt.Errorf("%w: client item %s is too long", ErrInvalid, limit.field)
		}
	}
	return input, nil
}

var clientItemColumns = `id, case_id, name, quantity, spec_note, needed_by, trade, status, status_by, status_at, created_at,
	needs_size, size_asked_at, size_plan, brand_model, width_mm, depth_mm, height_mm, voltage, size_revision, size_by, size_at, size_used, size_changed,
	COALESCE((SELECT string_agg(CAST(p.id AS TEXT), ',' ORDER BY p.id) FROM photos p WHERE p.client_item_id = client_supplied_items.id), ''),
	COALESCE(selection_id, 0), budget, ` + chosenSpecOfItem

const clientItemOrder = ` ORDER BY CASE WHEN status = 'delivered' THEN 1 ELSE 0 END, CASE WHEN needed_by = '' THEN 1 ELSE 0 END, needed_by, id`

func scanClientItem(row rowScanner) (ClientItem, error) {
	var item ClientItem
	var statusAt, askedAt, sizeAt, used sql.NullString
	var createdAt, photoIDs string
	size := &item.Size
	if err := row.Scan(&item.ID, &item.CaseID, &item.Name, &item.Quantity, &item.SpecNote, &item.NeededBy, &item.Trade,
		&item.Status, &item.StatusBy, &statusAt, &createdAt,
		&item.NeedsSize, &askedAt, &size.Plan, &size.BrandModel, &size.WidthMm, &size.DepthMm, &size.HeightMm, &size.Voltage, &size.Revision, &size.By, &sizeAt, &used, &size.Changed, &photoIDs,
		&item.SelectionID, &item.Budget, &item.ChosenSpec); err != nil {
		return ClientItem{}, err
	}
	item.StatusAt = parseTime(statusAt)
	item.CreatedAt = mustParseTime(createdAt)
	item.SizeAskedAt = parseTime(askedAt)
	size.At = parseTime(sizeAt)
	size.PhotoIDs = nonNilIDs(parseIDList(photoIDs))
	if used.Valid {
		size.Used = &ClientItemSpec{}
		if err := json.Unmarshal([]byte(used.String), size.Used); err != nil {
			return ClientItem{}, fmt.Errorf("decode used client item size: %w", err)
		}
	}
	item.noteSizeGaps()
	return item, nil
}

func (s *Store) queryClientItems(ctx context.Context, where string, args ...any) ([]ClientItem, error) {
	return queryClientItemsIn(ctx, s.db, where, args...)
}

func queryClientItemsIn(ctx context.Context, q queryer, where string, args ...any) ([]ClientItem, error) {
	items := []ClientItem{}
	err := eachRow(ctx, q, "client items", `SELECT `+clientItemColumns+` FROM client_supplied_items WHERE `+where+clientItemOrder, args,
		func(row rowScanner) error {
			item, err := scanClientItem(row)
			if err == nil {
				items = append(items, item)
			}
			return err
		})
	return items, err
}

func (s *Store) ListClientItems(ctx context.Context, caseID int64) ([]ClientItem, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	return s.CaseClientItems(ctx, caseID)
}

func (s *Store) CaseClientItems(ctx context.Context, caseID int64) ([]ClientItem, error) {
	return s.queryClientItems(ctx, `case_id = ?`, caseID)
}

func (s *Store) listClientItems(ctx context.Context, scope caseScope) (byCase[ClientItem], error) {
	where, args := scope.filter("case_id")
	items, err := s.queryClientItems(ctx, where, args...)
	return groupByCase(items, func(item ClientItem) int64 { return item.CaseID }), err
}

func (s *Store) OpenClientItems(ctx context.Context, caseIDs []int64) ([]ClientItem, error) {
	return s.queryClientItems(ctx, `case_id = ANY(?) AND ((status <> 'delivered' AND needed_by <> '') OR needs_size)`, caseIDs)
}

func (s *Store) getClientItem(ctx context.Context, id int64) (ClientItem, error) {
	item, err := scanClientItem(s.db.QueryRowContext(ctx, `SELECT `+clientItemColumns+` FROM client_supplied_items WHERE id = ?`, id))
	if err != nil {
		return ClientItem{}, notFoundIfNoRows(err)
	}
	return item, nil
}

func (s *Store) CreateClientItem(ctx context.Context, caseID int64, input ClientItemInput) (ClientItem, error) {
	input, err := input.normalized()
	if err != nil {
		return ClientItem{}, err
	}
	input.Status = cmp.Or(input.Status, ClientItemPending)
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		now := s.timestamp()
		statusBy, statusAt := statusStamp(input.Status, now)
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO client_supplied_items (case_id, name, quantity, spec_note, needed_by, trade, status, status_by, status_at, created_at, updated_at, needs_size, size_asked_at, budget)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(CAST(? AS BIGINT), 0)) RETURNING id`,
			caseID, input.Name, input.Quantity, input.SpecNote, input.NeededBy, input.Trade, input.Status, statusBy, statusAt, now, now, input.NeedsSize, askedStamp(input.NeedsSize, now), input.Budget).Scan(&id); err != nil {
			return fmt.Errorf("insert client item: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return ClientItem{}, err
	}
	return s.getClientItem(ctx, id)
}

func askedStamp(asked bool, now string) sql.NullString {
	return sql.NullString{String: now, Valid: asked}
}

func statusStamp(status ClientItemStatus, now string) (string, any) {
	if status == ClientItemPending {
		return "", nil
	}
	return ClientItemByDesigner, now
}

func (s *Store) UpdateClientItem(ctx context.Context, id int64, input ClientItemInput) (ClientItem, error) {
	input, err := input.normalized()
	if err != nil {
		return ClientItem{}, err
	}
	current, err := s.getClientItem(ctx, id)
	if err != nil {
		return ClientItem{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`UPDATE client_supplied_items SET name = ?, quantity = ?, spec_note = ?, needed_by = ?, trade = ?, updated_at = ?,
			   size_asked_at = CASE WHEN NOT CAST(? AS BOOLEAN) THEN NULL WHEN needs_size THEN size_asked_at ELSE ? END, needs_size = ?, budget = COALESCE(CAST(? AS BIGINT), budget) WHERE id = ?`,
			input.Name, input.Quantity, input.SpecNote, input.NeededBy, input.Trade, now, input.NeedsSize, now, input.NeedsSize, input.Budget, id); err != nil {
			return fmt.Errorf("update client item: %w", err)
		}
		if input.Status != "" && input.Status != current.Status {
			statusBy, statusAt := statusStamp(input.Status, now)
			if _, err := tx.ExecContext(ctx, `UPDATE client_supplied_items SET status = ?, status_by = ?, status_at = ? WHERE id = ?`,
				input.Status, statusBy, statusAt, id); err != nil {
				return fmt.Errorf("update client item status: %w", err)
			}
		}
		return touchCase(ctx, tx, current.CaseID, now)
	})
	if err != nil {
		return ClientItem{}, err
	}
	return s.getClientItem(ctx, id)
}

func (s *Store) DeleteClientItem(ctx context.Context, id int64) error {
	current, err := s.getClientItem(ctx, id)
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx, `UPDATE photos SET client_item_id = NULL WHERE client_item_id = ?`, id); err != nil {
			return fmt.Errorf("detach client item photos: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM client_supplied_items WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete client item: %w", err)
		}
		return touchCase(ctx, tx, current.CaseID, s.timestamp())
	})
}

func (s *Store) MarkClientItemByClient(ctx context.Context, caseID, id int64, input ClientItemStatusInput) (ClientItem, error) {
	if input.Status != ClientItemBought && input.Status != ClientItemDelivered {
		return ClientItem{}, fmt.Errorf("%w: clients can only mark an item bought or delivered", ErrInvalid)
	}
	current, err := s.getClientItem(ctx, id)
	if err != nil {
		return ClientItem{}, err
	}
	if current.CaseID != caseID {
		return ClientItem{}, ErrNotFound
	}
	delivered := fmt.Errorf("%w: client item is already delivered", ErrWrongState)
	if current.Status == ClientItemDelivered {
		return ClientItem{}, delivered
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		result, err := tx.ExecContext(ctx,
			`UPDATE client_supplied_items SET status = ?, status_by = ?, status_at = ?, updated_at = ? WHERE id = ? AND status <> ?`,
			input.Status, ClientItemByClient, now, now, id, ClientItemDelivered)
		if err != nil {
			return fmt.Errorf("mark client item: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return delivered
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return ClientItem{}, err
	}
	return s.getClientItem(ctx, id)
}
