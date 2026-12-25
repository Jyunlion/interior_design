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
	maxMaterialOrderItemRunes   = 100
	maxMaterialOrderVendorRunes = 50
	maxMaterialOrderNoteRunes   = 200
	maxMaterialOrderTradeRunes  = 30
)

type MaterialOrderInput struct {
	Item       string `json:"item"`
	Vendor     string `json:"vendor"`
	Note       string `json:"note"`
	Trade      string `json:"trade"`
	OrderedOn  string `json:"orderedOn"`
	ExpectedOn string `json:"expectedOn"`

	SelectionID *int64 `json:"selectionId"`
}

type MaterialOrder struct {
	ID            int64                         `json:"id"`
	CaseID        int64                         `json:"caseId"`
	Item          string                        `json:"item"`
	Vendor        string                        `json:"vendor"`
	Note          string                        `json:"note"`
	Trade         string                        `json:"trade"`
	OrderedOn     string                        `json:"orderedOn"`
	ExpectedOn    string                        `json:"expectedOn"`
	ArrivedOn     string                        `json:"arrivedOn"`
	CrewStartsOn  string                        `json:"crewStartsOn"`
	CrewVisitID   int64                         `json:"crewVisitId,omitempty"`
	Warnings      []domain.MaterialOrderWarning `json:"warnings"`
	ExpenseID     *int64                        `json:"expenseId"`
	ExpenseAmount int64                         `json:"expenseAmount"`
	CreatedAt     time.Time                     `json:"createdAt"`

	SelectionID    *int64                      `json:"selectionId"`
	SelectionState MaterialOrderSelectionState `json:"selectionState,omitempty"`
	SelectionNow   string                      `json:"selectionNow,omitempty"`

	AskedOn string `json:"askedOn"`
}

func (o MaterialOrder) has(warning domain.MaterialOrderWarning) bool {
	for _, w := range o.Warnings {
		if w == warning {
			return true
		}
	}
	return false
}

func (input MaterialOrderInput) normalized(today string) (MaterialOrderInput, error) {
	input.Item = strings.Join(strings.Fields(input.Item), " ")
	input.Vendor = strings.TrimSpace(input.Vendor)
	input.Note = strings.TrimSpace(input.Note)
	input.Trade = strings.TrimSpace(input.Trade)
	input.OrderedOn = strings.TrimSpace(input.OrderedOn)
	input.ExpectedOn = strings.TrimSpace(input.ExpectedOn)
	if input.OrderedOn == "" {
		input.OrderedOn = today
	}
	if input.Item == "" {
		return input, fmt.Errorf("%w: material order item is required", ErrInvalid)
	}
	limits := []struct {
		value, field string
		max          int
	}{
		{input.Item, "item", maxMaterialOrderItemRunes},
		{input.Vendor, "vendor", maxMaterialOrderVendorRunes},
		{input.Note, "note", maxMaterialOrderNoteRunes},
		{input.Trade, "trade", maxMaterialOrderTradeRunes},
	}
	for _, limit := range limits {
		if utf8.RuneCountInString(limit.value) > limit.max {
			return input, fmt.Errorf("%w: material order %s is too long", ErrInvalid, limit.field)
		}
	}
	for _, day := range []string{input.OrderedOn, input.ExpectedOn} {
		if day == "" {
			continue
		}
		if _, err := time.Parse(time.DateOnly, day); err != nil {
			return input, fmt.Errorf("%w: material order dates must be YYYY-MM-DD", ErrInvalid)
		}
	}
	if input.ExpectedOn != "" && input.ExpectedOn < input.OrderedOn {
		return input, fmt.Errorf("%w: expected arrival is before the order date", ErrInvalid)
	}
	return input, nil
}

var materialOrderOwnColumns = `mo.id, mo.case_id, mo.item, mo.vendor, mo.note, mo.trade, mo.ordered_on, mo.expected_on, mo.arrived_on,
	COALESCE((SELECT CAST(json_agg(json_build_object('id', ka.id, 'trade', ka.trade, 'startsOn', ` + crewEntryDayOf("ka") + `)) AS TEXT) FROM ` + siteVisits + ` ka
		WHERE ka.case_id = mo.case_id AND mo.trade <> '' AND ka.done_at IS NULL), ''), mo.created_at,
	mo.expense_id, COALESCE((SELECT e.amount FROM case_expenses e WHERE e.id = mo.expense_id), 0),
	mo.selection_id, ` + materialOrderAskedColumn + `, `

var (
	materialOrderColumns                   = materialOrderOwnColumns + orderedPlaceColumn
	materialOrderColumnsWithoutClientState = materialOrderOwnColumns + `''`
)

type openCrewStart struct {
	ID       int64        `json:"id"`
	Trade    string       `json:"trade"`
	StartsOn crewEntryDay `json:"startsOn"`
}

func firstCrewStartFor(trade, rawStarts string) (openCrewStart, error) {
	if rawStarts == "" {
		return openCrewStart{}, nil
	}
	var starts []openCrewStart
	if err := json.Unmarshal([]byte(rawStarts), &starts); err != nil {
		return openCrewStart{}, fmt.Errorf("decode open crew starts: %w", err)
	}
	return firstVisitOf(starts, trade), nil
}

func firstStartOf(starts []openCrewStart, trade string) string {
	return string(firstVisitOf(starts, trade).StartsOn)
}

func firstVisitOf(starts []openCrewStart, trade string) openCrewStart {
	var first openCrewStart
	for _, start := range starts {
		if domain.SameTrade(start.Trade, trade) && (first.StartsOn == "" || start.StartsOn < first.StartsOn) {
			first = start
		}
	}
	return first
}

const materialOrderOrder = ` ORDER BY CASE WHEN mo.arrived_on = '' THEN 0 ELSE 1 END, CASE WHEN mo.expected_on = '' THEN 1 ELSE 0 END,
	CASE WHEN mo.arrived_on = '' THEN mo.expected_on ELSE '' END, mo.arrived_on DESC, mo.id`

func (s *Store) queryMaterialOrders(ctx context.Context, where string, args ...any) ([]MaterialOrder, error) {
	return s.selectMaterialOrders(ctx, materialOrderColumns, where, args...)
}

func (s *Store) selectMaterialOrders(ctx context.Context, columns, where string, args ...any) ([]MaterialOrder, error) {
	today := s.today()
	orders := []MaterialOrder{}
	err := eachRow(ctx, s.db, "material orders", `SELECT `+columns+` FROM material_orders mo WHERE `+where+materialOrderOrder, args,
		func(row rowScanner) error {
			order, err := scanMaterialOrder(row, today)
			if err != nil {
				return err
			}
			orders = append(orders, order)
			return nil
		})
	return orders, err
}

func scanMaterialOrder(row rowScanner, today string, extra ...any) (MaterialOrder, error) {
	var order MaterialOrder
	var createdAt, crewStarts, place string
	var expenseID, selectionID sql.NullInt64
	dest := append([]any{&order.ID, &order.CaseID, &order.Item, &order.Vendor, &order.Note, &order.Trade, &order.OrderedOn,
		&order.ExpectedOn, &order.ArrivedOn, &crewStarts, &createdAt, &expenseID, &order.ExpenseAmount, &selectionID, &order.AskedOn, &place}, extra...)
	if err := row.Scan(dest...); err != nil {
		return order, err
	}
	order.ExpenseID = nullableID(expenseID)
	order.SelectionID = nullableID(selectionID)
	err := order.compareWithSelection(place)
	if err != nil {
		return order, err
	}
	visit, err := firstCrewStartFor(order.Trade, crewStarts)
	if err != nil {
		return order, err
	}
	order.CrewStartsOn, order.CrewVisitID = string(visit.StartsOn), visit.ID
	order.CreatedAt = mustParseTime(createdAt)
	order.Warnings = domain.MaterialOrderWarnings(order.ExpectedOn, order.ArrivedOn, order.CrewStartsOn, today)
	return order, nil
}

func (s *Store) ListMaterialOrders(ctx context.Context, caseID int64) ([]MaterialOrder, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	return s.queryMaterialOrders(ctx, `mo.case_id = ?`, caseID)
}

func (s *Store) listMaterialOrders(ctx context.Context, scope caseScope) (byCase[MaterialOrder], error) {
	where, args := scope.filter("mo.case_id")
	orders, err := s.queryMaterialOrders(ctx, where, args...)
	return groupByCase(orders, func(order MaterialOrder) int64 { return order.CaseID }), err
}

func (s *Store) getMaterialOrder(ctx context.Context, id int64) (MaterialOrder, error) {
	orders, err := s.queryMaterialOrders(ctx, `mo.id = ?`, id)
	if err != nil {
		return MaterialOrder{}, err
	}
	if len(orders) == 0 {
		return MaterialOrder{}, ErrNotFound
	}
	return orders[0], nil
}

func (s *Store) CreateMaterialOrder(ctx context.Context, caseID int64, input MaterialOrderInput) (MaterialOrder, error) {
	ids, err := s.CreateMaterialOrders(ctx, caseID, []MaterialOrderInput{input})
	if err != nil {
		return MaterialOrder{}, err
	}
	return s.getMaterialOrder(ctx, ids[0])
}

func (s *Store) CreateMaterialOrders(ctx context.Context, caseID int64, inputs []MaterialOrderInput) ([]int64, error) {
	orders := make([]MaterialOrderInput, len(inputs))
	for i, input := range inputs {
		var err error
		if orders[i], err = input.normalized(s.today()); err != nil {
			return nil, err
		}
	}
	var ids []int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		if err := ensureOrderedSelectionsInCase(ctx, tx, caseID, orders); err != nil {
			return err
		}
		now := s.timestamp()
		var err error
		if ids, err = insertMaterialOrders(ctx, tx, caseID, orders, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	return ids, err
}

func insertMaterialOrders(ctx context.Context, tx *Tx, caseID int64, orders []MaterialOrderInput, now string) ([]int64, error) {
	rows := make([][]any, len(orders))
	for i, order := range orders {
		rows[i] = []any{caseID, order.Item, order.Vendor, order.Note, order.Trade, order.OrderedOn, order.ExpectedOn, order.SelectionID, now, now}
	}
	return addRows(ctx, tx, "material orders", `material_orders (case_id, item, vendor, note, trade, ordered_on, expected_on, selection_id, created_at, updated_at)`, `(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, rows)
}

func ensureSelectionInCase(ctx context.Context, tx *Tx, caseID int64, selectionID *int64) error {
	if selectionID == nil {
		return nil
	}
	var found bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM material_selections WHERE id = ? AND case_id = ?)`, *selectionID, caseID).Scan(&found); err != nil {
		return fmt.Errorf("find the ordered selection: %w", err)
	}
	if !found {
		return fmt.Errorf("%w: the ordered selection is not in this case", ErrInvalid)
	}
	return nil
}

func ensureOrderedSelectionsInCase(ctx context.Context, tx *Tx, caseID int64, orders []MaterialOrderInput) error {
	ordered := []int64{}
	for _, order := range orders {
		if order.SelectionID != nil {
			ordered = append(ordered, *order.SelectionID)
		}
	}
	if len(ordered) == 0 {
		return nil
	}
	var found bool
	if err := tx.QueryRowContext(ctx, `SELECT NOT EXISTS (SELECT 1 FROM unnest(CAST(? AS BIGINT[])) ordered(id) WHERE NOT EXISTS (SELECT 1 FROM material_selections s WHERE s.id = ordered.id AND s.case_id = ?))`, ordered, caseID).Scan(&found); err != nil {
		return fmt.Errorf("find the ordered selections: %w", err)
	}
	if !found {
		return fmt.Errorf("%w: the ordered selection is not in this case", ErrInvalid)
	}
	return nil
}

func (s *Store) UpdateMaterialOrder(ctx context.Context, id int64, input MaterialOrderInput) (MaterialOrder, error) {
	input, err := input.normalized(s.today())
	if err != nil {
		return MaterialOrder{}, err
	}
	current, err := s.getMaterialOrder(ctx, id)
	if err != nil {
		return MaterialOrder{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureSelectionInCase(ctx, tx, current.CaseID, input.SelectionID); err != nil {
			return err
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`UPDATE material_orders SET item = ?, vendor = ?, note = ?, trade = ?, ordered_on = ?, expected_on = ?, selection_id = ?, updated_at = ? WHERE id = ?`,
			input.Item, input.Vendor, input.Note, input.Trade, input.OrderedOn, input.ExpectedOn, input.SelectionID, now, id); err != nil {
			return fmt.Errorf("update material order: %w", err)
		}
		return touchCase(ctx, tx, current.CaseID, now)
	})
	if err != nil {
		return MaterialOrder{}, err
	}
	return s.getMaterialOrder(ctx, id)
}

func (s *Store) MarkMaterialOrderArrived(ctx context.Context, id int64) (MaterialOrder, error) {
	return s.setMaterialOrderArrival(ctx, id, s.today(), `arrived_on = ''`, "material order has already arrived")
}

func (s *Store) ReopenMaterialOrder(ctx context.Context, id int64) (MaterialOrder, error) {
	return s.setMaterialOrderArrival(ctx, id, "", `arrived_on <> ''`, "material order has not arrived")
}

func (s *Store) setMaterialOrderArrival(ctx context.Context, id int64, arrivedOn, expected, conflict string) (MaterialOrder, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		var caseID int64
		err := tx.QueryRowContext(ctx, `UPDATE material_orders SET arrived_on = ?, updated_at = ? WHERE id = ? AND `+expected+` RETURNING case_id`, arrivedOn, now, id).Scan(&caseID)
		if errors.Is(err, sql.ErrNoRows) {
			return orderNotInState(ctx, tx, id, conflict)
		}
		if err != nil {
			return fmt.Errorf("update material order arrival: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return MaterialOrder{}, err
	}
	return answer(s, MaterialOrder{ID: id}, func() (MaterialOrder, error) { return s.getMaterialOrder(ctx, id) })
}

func orderNotInState(ctx context.Context, tx *Tx, id int64, conflict string) error {
	var exists bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM material_orders WHERE id = ?)`, id).Scan(&exists); err != nil {
		return fmt.Errorf("find material order: %w", err)
	}
	if !exists {
		return ErrNotFound
	}
	return fmt.Errorf("%w: %s", ErrWrongState, conflict)
}

func (s *Store) CreateMaterialOrderExpense(ctx context.Context, id int64, input ExpenseInput) (MaterialOrder, error) {
	input, err := s.newExpenseInput(input)
	if err != nil {
		return MaterialOrder{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		var arrivedOn string
		var expenseID sql.NullInt64
		if err := tx.QueryRowContext(ctx, `SELECT case_id, arrived_on, expense_id FROM material_orders WHERE id = ? FOR UPDATE`, id).
			Scan(&caseID, &arrivedOn, &expenseID); err != nil {
			return notFoundIfNoRows(err)
		}
		if arrivedOn == "" {
			return fmt.Errorf("%w: only an arrived material order can become an expense", ErrWrongState)
		}
		if expenseID.Valid {
			return fmt.Errorf("%w: material order is already an expense", ErrWrongState)
		}
		now := s.timestamp()
		newExpenseID, err := insertExpense(ctx, tx, caseID, input, now)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE material_orders SET expense_id = ?, updated_at = ? WHERE id = ?`, newExpenseID, now, id); err != nil {
			return fmt.Errorf("link material order expense: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return MaterialOrder{}, err
	}
	return s.getMaterialOrder(ctx, id)
}

func (s *Store) DeleteMaterialOrder(ctx context.Context, id int64) error {
	current, err := s.getMaterialOrder(ctx, id)
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx, `DELETE FROM material_orders WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete material order: %w", err)
		}
		return touchCase(ctx, tx, current.CaseID, s.timestamp())
	})
}

type materialOrderCounts struct {
	overdue, late int
}

func countMaterialOrderWarnings(orders []MaterialOrder) map[int64]materialOrderCounts {
	counts := map[int64]materialOrderCounts{}
	for _, order := range orders {
		entry := counts[order.CaseID]
		switch {
		case order.has(domain.MaterialOrderOverdue):
			entry.overdue++
		case order.has(domain.MaterialOrderLateForCrew):
			entry.late++
		default:
			continue
		}
		counts[order.CaseID] = entry
	}
	return counts
}

type MaterialDelivery struct {
	ID     int64  `json:"id"`
	Item   string `json:"item"`
	Vendor string `json:"vendor,omitempty"`
}

func deliveriesOn(orders []MaterialOrder, day string) byCase[MaterialDelivery] {
	due := byCase[MaterialDelivery]{}
	for _, order := range orders {
		if order.ExpectedOn == day {
			due.add(order.CaseID, MaterialDelivery{ID: order.ID, Item: order.Item, Vendor: order.Vendor})
		}
	}
	return due
}

func addMaterialOrderWarnings(cases []CaseWithSummary, orders []MaterialOrder, today string) {
	counts := countMaterialOrderWarnings(orders)
	deliveries := deliveriesOn(orders, today)
	for i := range cases {
		if cases[i].ArchivedAt != nil {
			continue
		}
		entry := counts[cases[i].ID]
		cases[i].Summary.MaterialOrdersOverdue = entry.overdue
		cases[i].Summary.MaterialOrdersLate = entry.late
		cases[i].Summary.DeliveriesToday = deliveries[cases[i].ID]
	}
}

func (s *Store) CrewMaterialOrders(ctx context.Context, caseID int64, trade, crewStartsOn string) ([]MaterialOrder, error) {
	orders, err := s.selectMaterialOrders(ctx, materialOrderColumnsWithoutClientState, `mo.case_id = ? AND mo.trade <> ''`, caseID)
	if err != nil {
		return nil, err
	}
	today := s.today()
	matched := []MaterialOrder{}
	for _, order := range orders {
		if !domain.SameTrade(order.Trade, trade) {
			continue
		}
		order.CrewStartsOn = crewStartsOn
		order.Warnings = domain.MaterialOrderWarnings(order.ExpectedOn, order.ArrivedOn, crewStartsOn, today)
		matched = append(matched, order)
	}
	return matched, nil
}
