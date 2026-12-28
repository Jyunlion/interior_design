package store

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type ownerKind string

const (
	ownerQuote       ownerKind = "quote"
	ownerChangeOrder ownerKind = "change_order"
)

const maxListDetailRunes = maxListItems * 60

const lineItemColumns = `trade, name, unit, quantity_milli, unit_price, brand_model, note, unit_cost, COALESCE(selection_id, 0), space, outlet_kind, outlet_count, cabinet_kind, cabinet_width_cm, surface_kind, surface_amount, light_kind, light_amount, door_kind, door_count, aircon_kind, aircon_count, list_detail, selection_delta, selection_unit_delta, selection_spec_before, usual_price, usual_cost`

func lineItemTargets(item *domain.LineItem) []any {
	return []any{&item.Trade, &item.Name, &item.Unit, &item.QuantityMilli, &item.UnitPrice, &item.BrandModel, &item.Note, &item.UnitCost, &item.SelectionID, &item.Space,
		&item.OutletKind, &item.OutletCount, &item.CabinetKind, &item.CabinetWidthCm, &item.SurfaceKind, &item.SurfaceAmount, &item.LightKind, &item.LightAmount, &item.DoorKind, &item.DoorCount, &item.AirconKind, &item.AirconCount, &item.ListDetail,
		&item.SelectionDelta, &item.SelectionUnitDelta, &item.SelectionSpecBefore, &item.UsualPrice, &item.UsualCost}
}

type LineItemView struct {
	domain.LineItem
	Amount int64 `json:"amount"`
}

func viewItems(items []domain.LineItem) []LineItemView {
	views := make([]LineItemView, len(items))
	for i, item := range items {
		views[i] = LineItemView{LineItem: item, Amount: item.Amount()}
	}
	return views
}

func normalizeItems(items []domain.LineItem, allowNegative bool) ([]domain.LineItem, error) {
	result := make([]domain.LineItem, 0, len(items))
	for i, item := range items {
		item.Trade = strings.TrimSpace(item.Trade)
		item.Name = strings.TrimSpace(item.Name)
		item.Unit = strings.TrimSpace(item.Unit)
		item.Space = domain.ItemSpace(item.Space)
		item.OutletKind, item.CabinetKind, item.SurfaceKind = strings.TrimSpace(item.OutletKind), strings.TrimSpace(item.CabinetKind), strings.TrimSpace(item.SurfaceKind)
		item.LightKind = strings.TrimSpace(item.LightKind)
		item.DoorKind = strings.TrimSpace(item.DoorKind)
		item.AirconKind = strings.TrimSpace(item.AirconKind)
		if allowNegative {
			item = item.WithoutListSource().WithChangeOrderSelection()
		} else {
			item = item.WithQuoteSelection()
		}
		item.ListDetail = strings.TrimSpace(item.ListDetail)
		if item.OutletKind == "" && item.CabinetKind == "" && item.SurfaceKind == "" && item.LightKind == "" && item.DoorKind == "" && item.AirconKind == "" {
			item.ListDetail = ""
		}
		if item.OutletKind == "" {
			item.OutletCount = 0
		}
		if item.CabinetKind == "" {
			item.CabinetWidthCm = 0
		}
		if item.SurfaceKind == "" {
			item.SurfaceAmount = 0
		}
		if item.LightKind == "" {
			item.LightAmount = 0
		}
		if item.DoorKind == "" {
			item.DoorCount = 0
		}
		if item.AirconKind == "" {
			item.AirconCount = 0
		}
		if tooLong(item.OutletKind, maxOutletKindRunes) || item.OutletCount < 0 || item.OutletCount > maxOutletQuantity*maxListItems {
			return nil, fmt.Errorf("%w: item %d has an invalid outlet source", ErrInvalid, i+1)
		}
		if tooLong(item.CabinetKind, maxCabinetGroupRunes) || item.CabinetWidthCm < 0 || item.CabinetWidthCm > maxCabinetWidthCm*maxListItems {
			return nil, fmt.Errorf("%w: item %d has an invalid cabinet source", ErrInvalid, i+1)
		}
		if tooLong(item.SurfaceKind, maxSurfaceKindRunes) || item.SurfaceAmount < 0 || item.SurfaceAmount > maxSurfaceAmount {
			return nil, fmt.Errorf("%w: item %d has an invalid surface source", ErrInvalid, i+1)
		}
		if tooLong(item.LightKind, maxLightGroupRunes) || item.LightAmount < 0 || item.LightAmount > maxLightLengthCm*maxListItems {
			return nil, fmt.Errorf("%w: item %d has an invalid light source", ErrInvalid, i+1)
		}
		if tooLong(item.DoorKind, maxDoorGroupRunes) || item.DoorCount < 0 || item.DoorCount > maxDoorQuantity*maxListItems {
			return nil, fmt.Errorf("%w: item %d has an invalid door source", ErrInvalid, i+1)
		}
		if tooLong(item.AirconKind, maxAirconGroupRunes) || item.AirconCount < 0 || item.AirconCount > maxAirconQuantity*maxListItems {
			return nil, fmt.Errorf("%w: item %d has an invalid aircon source", ErrInvalid, i+1)
		}
		if tooLong(item.ListDetail, maxListDetailRunes) {
			return nil, fmt.Errorf("%w: item %d has a list detail that is too long", ErrInvalid, i+1)
		}
		if item.Name == "" {
			return nil, fmt.Errorf("%w: item %d has no name", ErrInvalid, i+1)
		}
		if item.Unit == "" {
			return nil, fmt.Errorf("%w: item %d has no unit", ErrInvalid, i+1)
		}
		if tooLong(item.Space, maxListSpaceRunes) {
			return nil, fmt.Errorf("%w: item %d has a space name that is too long", ErrInvalid, i+1)
		}
		if item.UnitPrice < 0 {
			return nil, fmt.Errorf("%w: item %d has negative unit price", ErrInvalid, i+1)
		}
		if item.UnitCost < 0 {
			return nil, fmt.Errorf("%w: item %d has negative unit cost", ErrInvalid, i+1)
		}
		item = item.WithCurrentClientPrices()
		if item.QuantityMilli == 0 || (!allowNegative && item.QuantityMilli < 0) {
			return nil, fmt.Errorf("%w: item %d has invalid quantity", ErrInvalid, i+1)
		}
		result = append(result, item)
	}
	return result, nil
}

func replaceItems(tx *Tx, kind ownerKind, ownerID int64, items []domain.LineItem, known knownPriceDates, now string) {
	tx.later(`DELETE FROM line_items WHERE owner_kind = ? AND owner_id = ?`, kind, ownerID)
	addItems(tx, kind, ownerID, items, known, now)
}

func replaceChangeOrderItems(ctx context.Context, tx *Tx, orderID int64, items []domain.LineItem, now string) error {
	known, err := priceDatesForChangeOrder(ctx, tx, orderID)
	if err != nil {
		return err
	}
	replaceItems(tx, ownerChangeOrder, orderID, items, known, now)
	return nil
}

func addItems(tx *Tx, kind ownerKind, ownerID int64, items []domain.LineItem, known knownPriceDates, now string) {
	position := 0
	for chunk := range slices.Chunk(known.withUsualPrices(items), maxItemsPerInsert) {
		insertItems(tx, kind, ownerID, position, chunk, known, now)
		position += len(chunk)
	}
}

const maxItemsPerInsert = 500

func insertItems(tx *Tx, kind ownerKind, ownerID int64, from int, items []domain.LineItem, known knownPriceDates, now string) {
	const row = `, (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULLIF(?, 0), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
	args := []any{}
	for i, item := range items {
		dates := known.of(item, now)
		args = append(args, kind, ownerID, from+i, item.Trade, item.Name, item.Unit, item.QuantityMilli, item.UnitPrice, item.BrandModel, item.Note, item.UnitCost, item.SelectionID, item.Space, item.OutletKind, item.OutletCount, item.CabinetKind, item.CabinetWidthCm, item.SurfaceKind, item.SurfaceAmount, item.LightKind, item.LightAmount, item.DoorKind, item.DoorCount, item.AirconKind, item.AirconCount, item.ListDetail, item.SelectionDelta, item.SelectionUnitDelta, item.SelectionSpecBefore, item.UsualPrice, item.UsualCost, dates.price, dates.cost)
	}
	tx.later(`INSERT INTO line_items (owner_kind, owner_id, position, trade, name, unit, quantity_milli, unit_price, brand_model, note, unit_cost, selection_id, space, outlet_kind, outlet_count, cabinet_kind, cabinet_width_cm, surface_kind, surface_amount, light_kind, light_amount, door_kind, door_count, aircon_kind, aircon_count, list_detail, selection_delta, selection_unit_delta, selection_spec_before, usual_price, usual_cost, price_set_at, cost_set_at)
		 VALUES `+strings.TrimPrefix(strings.Repeat(row, len(items)), ", "), args...)
}

type queryer interface {
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
}

func loadItemsForCase(ctx context.Context, q queryer, kind ownerKind, ownerTable string, scope caseScope) (map[int64][]domain.LineItem, error) {
	if reads, ok := caseReadsFor(ctx, scope); ok {
		return reads.itemsOf(ctx, q, kind)
	}
	where, args := scope.filter("case_id")
	rows, err := q.QueryContext(ctx,
		`SELECT owner_id, `+lineItemColumns+`
		 FROM line_items WHERE owner_kind = ? AND owner_id IN (SELECT id FROM `+ownerTable+` WHERE `+where+`)
		 ORDER BY owner_id, position`, append([]any{kind}, args...)...)
	if err != nil {
		return nil, fmt.Errorf("load items for case: %w", err)
	}
	defer func() { _ = rows.Close() }()
	byOwner := map[int64][]domain.LineItem{}
	for rows.Next() {
		var ownerID int64
		var item domain.LineItem
		if err := rows.Scan(append([]any{&ownerID}, lineItemTargets(&item)...)...); err != nil {
			return nil, fmt.Errorf("scan item: %w", err)
		}
		byOwner[ownerID] = append(byOwner[ownerID], item)
	}
	return byOwner, rows.Err()
}

func loadItems(ctx context.Context, q queryer, kind ownerKind, ownerID int64) ([]domain.LineItem, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT `+lineItemColumns+`
		 FROM line_items WHERE owner_kind = ? AND owner_id = ? ORDER BY position`, kind, ownerID)
	if err != nil {
		return nil, fmt.Errorf("load items: %w", err)
	}
	defer func() { _ = rows.Close() }()
	items := []domain.LineItem{}
	for rows.Next() {
		var item domain.LineItem
		if err := rows.Scan(lineItemTargets(&item)...); err != nil {
			return nil, fmt.Errorf("scan item: %w", err)
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func copiedElsewhere(items []domain.LineItem) []domain.LineItem {
	cleared := make([]domain.LineItem, len(items))
	for i, item := range items {
		cleared[i] = item.WithoutListSource().WithoutSelection().AtUsualPrice()
	}
	return cleared
}

func ItemsForClient(items []LineItemView) []LineItemView {
	hidden := make([]LineItemView, len(items))
	for i, item := range items {
		item.UnitCost, item.UsualPrice, item.UsualCost = 0, 0, 0
		detail := item.ListDetail
		item.LineItem = item.WithoutListSource().WithoutSelection()
		item.ListDetail = detail
		hidden[i] = item
	}
	return hidden
}
