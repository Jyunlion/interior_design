package store

import (
	"context"
	"database/sql"
	"encoding/json"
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
	Warnings      []domain.MaterialOrderWarning `json:"warnings"`
	ExpenseID     *int64                        `json:"expenseId"`
	ExpenseAmount int64                         `json:"expenseAmount"`
	CreatedAt     time.Time                     `json:"createdAt"`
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

const materialOrderColumns = `mo.id, mo.case_id, mo.item, mo.vendor, mo.note, mo.trade, mo.ordered_on, mo.expected_on, mo.arrived_on,
	COALESCE((SELECT CAST(json_agg(json_build_object('trade', ka.trade, 'startsOn', ka.starts_on)) AS TEXT) FROM crew_assignments ka
		WHERE ka.case_id = mo.case_id AND mo.trade <> '' AND ka.done_at IS NULL), ''), mo.created_at,
	mo.expense_id, COALESCE((SELECT e.amount FROM case_expenses e WHERE e.id = mo.expense_id), 0)`

type openCrewStart struct {
	Trade    string `json:"trade"`
	StartsOn string `json:"startsOn"`
}

func firstCrewStartFor(trade, rawStarts string) (string, error) {
	if rawStarts == "" {
		return "", nil
	}
	var starts []openCrewStart
	if err := json.Unmarshal([]byte(rawStarts), &starts); err != nil {
		return "", fmt.Errorf("decode open crew starts: %w", err)
	}
	first := ""
	for _, start := range starts {
		if domain.SameTrade(start.Trade, trade) && (first == "" || start.StartsOn < first) {
			first = start.StartsOn
		}
	}
	return first, nil
}

const materialOrderOrder = ` ORDER BY CASE WHEN mo.arrived_on = '' THEN 0 ELSE 1 END, CASE WHEN mo.expected_on = '' THEN 1 ELSE 0 END,
	CASE WHEN mo.arrived_on = '' THEN mo.expected_on ELSE '' END, mo.arrived_on DESC, mo.id`

func (s *Store) queryMaterialOrders(ctx context.Context, where string, args ...any) ([]MaterialOrder, error) {
	today := s.today()
	orders := []MaterialOrder{}
	err := eachRow(ctx, s.db, "material orders", `SELECT `+materialOrderColumns+` FROM material_orders mo WHERE `+where+materialOrderOrder, args,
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
	var createdAt, crewStarts string
	var expenseID sql.NullInt64
	dest := append([]any{&order.ID, &order.CaseID, &order.Item, &order.Vendor, &order.Note, &order.Trade, &order.OrderedOn,
		&order.ExpectedOn, &order.ArrivedOn, &crewStarts, &createdAt, &expenseID, &order.ExpenseAmount}, extra...)
	if err := row.Scan(dest...); err != nil {
		return order, err
	}
	order.ExpenseID = nullableID(expenseID)
	var err error
	if order.CrewStartsOn, err = firstCrewStartFor(order.Trade, crewStarts); err != nil {
		return order, err
	}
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
	input, err := input.normalized(s.today())
	if err != nil {
		return MaterialOrder{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		now := s.timestamp()
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO material_orders (case_id, item, vendor, note, trade, ordered_on, expected_on, created_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			caseID, input.Item, input.Vendor, input.Note, input.Trade, input.OrderedOn, input.ExpectedOn, now, now).Scan(&id); err != nil {
			return fmt.Errorf("insert material order: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return MaterialOrder{}, err
	}
	return s.getMaterialOrder(ctx, id)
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
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`UPDATE material_orders SET item = ?, vendor = ?, note = ?, trade = ?, ordered_on = ?, expected_on = ?, updated_at = ? WHERE id = ?`,
			input.Item, input.Vendor, input.Note, input.Trade, input.OrderedOn, input.ExpectedOn, now, id); err != nil {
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
	current, err := s.getMaterialOrder(ctx, id)
	if err != nil {
		return MaterialOrder{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		result, err := tx.ExecContext(ctx, `UPDATE material_orders SET arrived_on = ?, updated_at = ? WHERE id = ? AND `+expected, arrivedOn, now, id)
		if err != nil {
			return fmt.Errorf("update material order arrival: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return fmt.Errorf("%w: %s", ErrWrongState, conflict)
		}
		return touchCase(ctx, tx, current.CaseID, now)
	})
	if err != nil {
		return MaterialOrder{}, err
	}
	return s.getMaterialOrder(ctx, id)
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

func (s *Store) withMaterialOrderWarnings(ctx context.Context, scope caseScope, cases []CaseWithSummary) (byCase[MaterialOrder], error) {
	where, args := scope.filter("mo.case_id")
	orders, err := s.queryMaterialOrders(ctx, where+` AND mo.arrived_on = '' AND (mo.expected_on <> '' OR mo.trade <> '')`, args...)
	if err != nil {
		return nil, err
	}
	counts := countMaterialOrderWarnings(orders)
	for i := range cases {
		if cases[i].ArchivedAt != nil {
			continue
		}
		entry := counts[cases[i].ID]
		cases[i].Summary.MaterialOrdersOverdue = entry.overdue
		cases[i].Summary.MaterialOrdersLate = entry.late
	}
	return groupByCase(orders, func(order MaterialOrder) int64 { return order.CaseID }), nil
}

func (s *Store) CrewMaterialOrders(ctx context.Context, caseID int64, trade, crewStartsOn string) ([]MaterialOrder, error) {
	orders, err := s.queryMaterialOrders(ctx, `mo.case_id = ? AND mo.trade <> ''`, caseID)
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
