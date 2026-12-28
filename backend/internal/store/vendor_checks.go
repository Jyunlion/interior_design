package store

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxVendorAsks       = 50
	maxVendorAskRunes   = 100
	maxVendorCheckMoney = 999_999_999
	forgottenOrderMonth = 2
)

type VendorCheckMethod string

const (
	VendorPaidByTransfer VendorCheckMethod = "transfer"
	VendorPaidByCash     VendorCheckMethod = "cash"
	VendorPaidByCheque   VendorCheckMethod = "cheque"
)

type VendorAsk struct {
	What   string `json:"what"`
	Amount int64  `json:"amount"`
	On     string `json:"on"`
}

type VendorLine struct {
	ExpenseID     int64  `json:"expenseId"`
	CaseID        int64  `json:"caseId"`
	CaseName      string `json:"caseName"`
	Site          string `json:"site"`
	Payee         string `json:"payee"`
	Trade         string `json:"trade"`
	Item          string `json:"item"`
	Amount        int64  `json:"amount"`
	SpentOn       string `json:"spentOn"`
	PaidOn        string `json:"paidOn"`
	ExpectedPayOn string `json:"expectedPayOn"`
	FromOrder     bool   `json:"fromOrder"`
	Ticked        bool   `json:"ticked"`
	VendorAmount  *int64 `json:"vendorAmount"`
}

type VendorOrder struct {
	ID         int64  `json:"id"`
	CaseID     int64  `json:"caseId"`
	CaseName   string `json:"caseName"`
	Site       string `json:"site"`
	Vendor     string `json:"vendor"`
	Trade      string `json:"trade"`
	Item       string `json:"item"`
	Note       string `json:"note"`
	OrderedOn  string `json:"orderedOn"`
	ExpectedOn string `json:"expectedOn"`
	ArrivedOn  string `json:"arrivedOn"`
}

type PaidVendorCheck struct {
	ID     int64             `json:"id"`
	Total  int64             `json:"total"`
	Count  int               `json:"count"`
	Method VendorCheckMethod `json:"method"`
	PaidOn string            `json:"paidOn"`
}

type VendorSummary struct {
	Name     string   `json:"name"`
	Names    []string `json:"names"`
	Supplier bool     `json:"supplier"`
	Unpaid   int      `json:"unpaid"`
	Owed     int64    `json:"owed"`
	Cases    int      `json:"cases"`
	Orders   int      `json:"orders"`
	Ticked   int      `json:"ticked"`
	Started  bool     `json:"started"`
	PaidSum  int64    `json:"paidSum"`
}

type VendorMonth struct {
	Today   string          `json:"today"`
	Month   string          `json:"month"`
	Vendors []VendorSummary `json:"vendors"`
}

type VendorStatement struct {
	Today       string            `json:"today"`
	Month       string            `json:"month"`
	Vendor      string            `json:"vendor"`
	Names       []string          `json:"names"`
	BankAccount *CrewBankAccount  `json:"bankAccount"`
	Total       *int64            `json:"total"`
	Asks        []VendorAsk       `json:"asks"`
	Lines       []VendorLine      `json:"lines"`
	Orders      []VendorOrder     `json:"orders"`
	Paid        []PaidVendorCheck `json:"paid"`
}

type VendorCheckLineInput struct {
	ExpenseID    int64  `json:"expenseId"`
	Ticked       bool   `json:"ticked"`
	VendorAmount *int64 `json:"vendorAmount"`
}

type VendorCheckInput struct {
	Vendor string                 `json:"vendor"`
	Month  string                 `json:"month"`
	Total  *int64                 `json:"total"`
	Lines  []VendorCheckLineInput `json:"lines"`
	Asks   []VendorAsk            `json:"asks"`
}

type VendorCheckPayInput struct {
	Vendor   string            `json:"vendor"`
	Month    string            `json:"month"`
	Total    int64             `json:"total"`
	PaidOn   string            `json:"paidOn"`
	Method   VendorCheckMethod `json:"method"`
	Expenses []PayoutExpense   `json:"expenses"`
}

type vendorCheck struct {
	id     int64
	vendor string
	total  sql.NullInt64
	asks   []VendorAsk
	method VendorCheckMethod
	paidOn string
	count  int
}

func (check vendorCheck) isPaid() bool {
	return check.paidOn != ""
}

type vendorMonth struct {
	month     string
	first     string
	last      string
	longAgo   string
	book      domain.PayeeBook
	lines     []VendorLine
	orders    []VendorOrder
	suppliers map[string]bool
	checks    []vendorCheck
}

func newVendorMonth(month string) (vendorMonth, error) {
	first, err := time.Parse("2006-01", month)
	if err != nil {
		return vendorMonth{}, fmt.Errorf("%w: month must be YYYY-MM", ErrInvalid)
	}
	return vendorMonth{
		month: month, first: first.Format(time.DateOnly), last: first.AddDate(0, 1, -1).Format(time.DateOnly),
		longAgo: first.AddDate(0, -forgottenOrderMonth, 0).Format(time.DateOnly), suppliers: map[string]bool{},
	}, nil
}

func (s *Store) readVendorMonth(ctx context.Context, month string) (vendorMonth, error) {
	found, err := newVendorMonth(month)
	if err != nil {
		return found, err
	}
	var suppliers []string
	err = s.Together(ctx,
		readInto(&found.book, s.crewPayeeBook),
		readInto(&found.lines, found.linesFrom(s)),
		readInto(&found.orders, found.ordersFrom(s)),
		readInto(&suppliers, s.supplierNames),
		readInto(&found.checks, func(ctx context.Context) ([]vendorCheck, error) { return vendorChecksOf(ctx, s.db, month) }),
	)
	for _, name := range suppliers {
		found.suppliers[found.book.PersonKey(name)] = true
	}
	return found, err
}

func (m vendorMonth) linesFrom(s *Store) func(context.Context) ([]VendorLine, error) {
	return func(ctx context.Context) ([]VendorLine, error) {
		lines := []VendorLine{}
		err := eachRow(ctx, s.db, "vendor lines",
			`SELECT e.id, c.id, c.name, c.address, c.client_name, e.payee, e.trade, COALESCE(NULLIF(e.note, ''), mo.item, ''), e.amount, e.spent_on,
			        CASE WHEN e.paid = 1 THEN COALESCE(e.paid_on, e.spent_on) ELSE '' END, COALESCE(e.expected_pay_on, ''), mo.id IS NOT NULL, COALESCE(x.ticked, FALSE), x.vendor_amount
			 FROM case_expenses e JOIN `+realCases+` c ON c.id = e.case_id
			 LEFT JOIN material_orders mo ON mo.expense_id = e.id
			 LEFT JOIN (SELECT l.* FROM vendor_check_lines l JOIN vendor_checks k ON k.id = l.check_id WHERE k.month = ? AND k.paid_at IS NULL) x ON x.expense_id = e.id
			 WHERE (e.paid = 0 AND e.spent_on <= ?) OR e.spent_on BETWEEN ? AND ? OR x.expense_id IS NOT NULL
			 ORDER BY e.spent_on, e.id`, []any{m.month, m.last, m.first, m.last},
			func(row rowScanner) error {
				var line VendorLine
				var address, client string
				var vendorAmount sql.NullInt64
				if err := row.Scan(&line.ExpenseID, &line.CaseID, &line.CaseName, &address, &client, &line.Payee, &line.Trade, &line.Item, &line.Amount, &line.SpentOn,
					&line.PaidOn, &line.ExpectedPayOn, &line.FromOrder, &line.Ticked, &vendorAmount); err != nil {
					return err
				}
				line.Site = domain.SiteForVendor(line.CaseName, address, client)
				line.VendorAmount = nullableID(vendorAmount)
				lines = append(lines, line)
				return nil
			})
		return lines, err
	}
}

func (m vendorMonth) ordersFrom(s *Store) func(context.Context) ([]VendorOrder, error) {
	return func(ctx context.Context) ([]VendorOrder, error) {
		orders := []VendorOrder{}
		err := eachRow(ctx, s.db, "vendor orders without an expense",
			`SELECT mo.id, c.id, c.name, c.address, c.client_name, mo.vendor, mo.trade, mo.item, mo.note, mo.ordered_on, mo.expected_on, mo.arrived_on
			 FROM material_orders mo JOIN `+realCases+` c ON c.id = mo.case_id
			 WHERE mo.expense_id IS NULL AND mo.vendor <> '' AND mo.ordered_on <= ? AND (mo.arrived_on = '' OR mo.arrived_on >= ?) AND (c.archived_at IS NULL OR mo.arrived_on <> '')
			 ORDER BY CASE WHEN mo.arrived_on = '' THEN 1 ELSE 0 END, COALESCE(NULLIF(mo.arrived_on, ''), mo.ordered_on), mo.id`, []any{m.last, m.longAgo},
			func(row rowScanner) error {
				var order VendorOrder
				var address, client string
				if err := row.Scan(&order.ID, &order.CaseID, &order.CaseName, &address, &client, &order.Vendor, &order.Trade, &order.Item, &order.Note, &order.OrderedOn, &order.ExpectedOn, &order.ArrivedOn); err != nil {
					return err
				}
				order.Site = domain.SiteForVendor(order.CaseName, address, client)
				orders = append(orders, order)
				return nil
			})
		return orders, err
	}
}

func (s *Store) supplierNames(ctx context.Context) ([]string, error) {
	names := []string{}
	err := eachRow(ctx, s.db, "supplier names", `SELECT vendor FROM material_orders WHERE vendor <> '' AND `+notOfSample("case_id")+` UNION SELECT vendor FROM materials WHERE vendor <> ''`, nil,
		func(row rowScanner) error {
			var name string
			err := row.Scan(&name)
			names = append(names, name)
			return err
		})
	return names, err
}

func vendorChecksOf(ctx context.Context, q queryer, month string) ([]vendorCheck, error) {
	checks := []vendorCheck{}
	err := eachRow(ctx, q, "vendor checks",
		`SELECT k.id, k.vendor, k.statement_total, k.asks, k.method, COALESCE(k.paid_on, ''), (SELECT COUNT(*) FROM vendor_check_lines l WHERE l.check_id = k.id AND l.paid)
		 FROM vendor_checks k WHERE k.month = ? ORDER BY k.id`, []any{month},
		func(row rowScanner) error {
			var check vendorCheck
			var asks string
			if err := row.Scan(&check.id, &check.vendor, &check.total, &asks, &check.method, &check.paidOn, &check.count); err != nil {
				return err
			}
			checks = append(checks, check)
			return json.Unmarshal([]byte(asks), &checks[len(checks)-1].asks)
		})
	return checks, err
}

func (s *Store) VendorMonth(ctx context.Context, month string) (VendorMonth, error) {
	found, err := s.readVendorMonth(ctx, month)
	if err != nil {
		return VendorMonth{}, err
	}
	return VendorMonth{Today: s.today(), Month: month, Vendors: found.summaries()}, nil
}

func (m vendorMonth) summaries() []VendorSummary {
	vendors := []VendorSummary{}
	places := map[string]int{}
	cases := map[string]map[int64]bool{}
	vendorOf := func(name string) *VendorSummary {
		key := m.book.PersonKey(name)
		at, known := places[key]
		if !known {
			at = len(vendors)
			places[key] = at
			cases[key] = map[int64]bool{}
			shown, _ := personOf(m.book, name)
			vendors = append(vendors, VendorSummary{Name: shown, Names: []string{}, Supplier: m.suppliers[key] || domain.LooksLikeSupplier(shown)})
		}
		if !slices.Contains(vendors[at].Names, name) {
			vendors[at].Names = append(vendors[at].Names, name)
		}
		return &vendors[at]
	}
	seen := func(name string, caseID int64) {
		cases[m.book.PersonKey(name)][caseID] = true
	}
	for _, line := range m.lines {
		vendor := vendorOf(line.Payee)
		if line.PaidOn != "" {
			continue
		}
		vendor.Unpaid++
		vendor.Owed += line.Amount
		if line.Ticked {
			vendor.Ticked++
		}
		seen(line.Payee, line.CaseID)
	}
	for _, order := range m.orders {
		vendorOf(order.Vendor).Orders++
		seen(order.Vendor, order.CaseID)
	}
	for _, check := range m.checks {
		at, known := places[m.book.PersonKey(check.vendor)]
		if !known {
			continue
		}
		if check.isPaid() {
			vendors[at].PaidSum += check.total.Int64
		} else {
			vendors[at].Started = true
		}
	}
	for key, at := range places {
		vendors[at].Cases = len(cases[key])
	}
	slices.SortStableFunc(vendors, func(a, b VendorSummary) int {
		return cmp.Or(cmp.Compare(b.Owed, a.Owed), cmp.Compare(b.Orders, a.Orders), cmp.Compare(a.Name, b.Name))
	})
	return vendors
}

func (s *Store) VendorStatement(ctx context.Context, month, vendor string) (VendorStatement, error) {
	vendor = strings.TrimSpace(vendor)
	if vendor == "" {
		return VendorStatement{}, fmt.Errorf("%w: a vendor check needs a vendor", ErrInvalid)
	}
	found, err := s.readVendorMonth(ctx, month)
	if err != nil {
		return VendorStatement{}, err
	}
	key := found.book.PersonKey(vendor)
	name, contactID := personOf(found.book, vendor)
	statement := VendorStatement{Today: s.today(), Month: month, Vendor: name, Names: []string{}, Asks: []VendorAsk{}, Lines: []VendorLine{}, Orders: []VendorOrder{}, Paid: []PaidVendorCheck{}}
	called := func(name string) bool {
		if found.book.PersonKey(name) != key {
			return false
		}
		if !slices.Contains(statement.Names, name) {
			statement.Names = append(statement.Names, name)
		}
		return true
	}
	for _, line := range found.lines {
		if called(line.Payee) {
			statement.Lines = append(statement.Lines, line)
		}
	}
	for _, order := range found.orders {
		if called(order.Vendor) {
			statement.Orders = append(statement.Orders, order)
		}
	}
	for _, check := range found.checks {
		switch {
		case found.book.PersonKey(check.vendor) != key:
		case check.isPaid():
			statement.Paid = append(statement.Paid, PaidVendorCheck{ID: check.id, Total: check.total.Int64, Count: check.count, Method: check.method, PaidOn: check.paidOn})
		default:
			statement.Total, statement.Asks = nullableID(check.total), append(statement.Asks, check.asks...)
		}
	}
	if contactID != 0 {
		statement.BankAccount, err = s.crewBankAccount(ctx, contactID)
	}
	return statement, err
}

func (input VendorCheckInput) normalized() (VendorCheckInput, error) {
	input.Vendor = strings.TrimSpace(input.Vendor)
	if input.Vendor == "" {
		return input, fmt.Errorf("%w: a vendor check needs a vendor", ErrInvalid)
	}
	if _, err := newVendorMonth(input.Month); err != nil {
		return input, err
	}
	if input.Total != nil && !vendorMoney(*input.Total) {
		return input, fmt.Errorf("%w: vendor check amount is out of range", ErrInvalid)
	}
	if len(input.Lines) > maxBulkExpenses || len(input.Asks) > maxVendorAsks {
		return input, fmt.Errorf("%w: too many vendor check lines", ErrInvalid)
	}
	for _, line := range input.Lines {
		if line.VendorAmount != nil && !vendorMoney(*line.VendorAmount) {
			return input, fmt.Errorf("%w: vendor check amount is out of range", ErrInvalid)
		}
	}
	asks := []VendorAsk{}
	for _, ask := range input.Asks {
		ask.What = strings.TrimSpace(ask.What)
		if !vendorMoney(ask.Amount) || ask.Amount == 0 {
			return input, fmt.Errorf("%w: vendor check amount is out of range", ErrInvalid)
		}
		if utf8.RuneCountInString(ask.What) > maxVendorAskRunes {
			return input, fmt.Errorf("%w: a vendor question is too long", ErrInvalid)
		}
		if _, err := time.Parse(time.DateOnly, ask.On); ask.On != "" && err != nil {
			return input, fmt.Errorf("%w: a vendor question needs a valid day", ErrInvalid)
		}
		asks = append(asks, ask)
	}
	input.Asks = asks
	input.Lines = slices.DeleteFunc(slices.Clone(input.Lines), func(line VendorCheckLineInput) bool { return !line.Ticked && line.VendorAmount == nil })
	return input, nil
}

func vendorMoney(amount int64) bool {
	return amount >= 0 && amount <= maxVendorCheckMoney
}

func (input VendorCheckInput) isEmpty() bool {
	return input.Total == nil && len(input.Lines) == 0 && len(input.Asks) == 0
}

func (s *Store) SaveVendorCheck(ctx context.Context, input VendorCheckInput) error {
	input, err := input.normalized()
	if err != nil {
		return err
	}
	book, err := s.crewPayeeBook(ctx)
	if err != nil {
		return err
	}
	return s.changeAlone(ctx, "vendor_checks", func(tx *Tx) error {
		if input.isEmpty() {
			return dropOpenVendorChecks(ctx, tx, book, input.Vendor, input.Month, 0)
		}
		id, err := s.openVendorCheck(ctx, tx, book, input.Vendor, input.Month)
		if err != nil {
			return err
		}
		asks, err := json.Marshal(input.Asks)
		if err != nil {
			return fmt.Errorf("encode vendor questions: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE vendor_checks SET statement_total = ?, asks = ?, updated_at = ? WHERE id = ?`, input.Total, string(asks), s.timestamp(), id); err != nil {
			return fmt.Errorf("save vendor check: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM vendor_check_lines WHERE check_id = ?`, id); err != nil {
			return fmt.Errorf("clear vendor check lines: %w", err)
		}
		return insertVendorCheckLines(ctx, tx, id, input.Lines)
	})
}

func insertVendorCheckLines(ctx context.Context, tx *Tx, checkID int64, lines []VendorCheckLineInput) error {
	if len(lines) == 0 {
		return nil
	}
	ids, ticked, amounts := []int64{}, []bool{}, []*int64{}
	for _, line := range lines {
		ids, ticked, amounts = append(ids, line.ExpenseID), append(ticked, line.Ticked), append(amounts, line.VendorAmount)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO vendor_check_lines (check_id, expense_id, ticked, vendor_amount)
		 SELECT ?, e.id, x.ticked, x.vendor_amount
		 FROM unnest(CAST(? AS BIGINT[]), CAST(? AS BOOLEAN[]), CAST(? AS BIGINT[])) x(id, ticked, vendor_amount) JOIN case_expenses e ON e.id = x.id
		 WHERE `+notOfSample("e.case_id")+` ON CONFLICT DO NOTHING`, checkID, ids, ticked, amounts); err != nil {
		return fmt.Errorf("insert vendor check lines: %w", err)
	}
	return nil
}

func openVendorCheckIDs(ctx context.Context, tx *Tx, book domain.PayeeBook, vendor, month string) ([]int64, error) {
	checks, err := vendorChecksOf(ctx, tx, month)
	ids := []int64{}
	for _, check := range checks {
		if !check.isPaid() && book.PersonKey(check.vendor) == book.PersonKey(vendor) {
			ids = append(ids, check.id)
		}
	}
	return ids, err
}

func (s *Store) openVendorCheck(ctx context.Context, tx *Tx, book domain.PayeeBook, vendor, month string) (int64, error) {
	open, err := openVendorCheckIDs(ctx, tx, book, vendor, month)
	if err != nil {
		return 0, err
	}
	if len(open) > 0 {
		return open[0], dropOpenVendorChecks(ctx, tx, book, vendor, month, open[0])
	}
	now := s.timestamp()
	var id int64
	if err := tx.QueryRowContext(ctx, `INSERT INTO vendor_checks (vendor, month, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING id`, vendor, month, now, now).Scan(&id); err != nil {
		return 0, fmt.Errorf("insert vendor check: %w", err)
	}
	return id, nil
}

func dropOpenVendorChecks(ctx context.Context, tx *Tx, book domain.PayeeBook, vendor, month string, except int64) error {
	open, err := openVendorCheckIDs(ctx, tx, book, vendor, month)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM vendor_checks WHERE id = ANY(?) AND id <> ?`, open, except); err != nil {
		return fmt.Errorf("drop vendor checks: %w", err)
	}
	return nil
}

func (input VendorCheckPayInput) check() error {
	if strings.TrimSpace(input.Vendor) == "" {
		return fmt.Errorf("%w: a vendor check needs a vendor", ErrInvalid)
	}
	if _, err := newVendorMonth(input.Month); err != nil {
		return err
	}
	if !slices.Contains([]VendorCheckMethod{VendorPaidByTransfer, VendorPaidByCash, VendorPaidByCheque}, input.Method) {
		return fmt.Errorf("%w: unknown vendor payment method", ErrInvalid)
	}
	if len(input.Expenses) == 0 || len(input.Expenses) > maxBulkExpenses {
		return fmt.Errorf("%w: choose between 1 and 500 expenses", ErrInvalid)
	}
	var sum int64
	chosen := map[int64]bool{}
	for _, expense := range input.Expenses {
		if chosen[expense.ID] {
			return fmt.Errorf("%w: an expense is chosen twice", ErrInvalid)
		}
		chosen[expense.ID] = true
		sum += expense.Amount
	}
	if sum != input.Total {
		return fmt.Errorf("%w: the vendor statement does not match the ticked lines", ErrInvalid)
	}
	return nil
}

func (s *Store) PayVendorCheck(ctx context.Context, input VendorCheckPayInput) error {
	if err := input.check(); err != nil {
		return err
	}
	paidOn, err := MarkExpensesPaidInput{PaidOn: input.PaidOn}.paidOn(s.today())
	if err != nil {
		return err
	}
	book, err := s.crewPayeeBook(ctx)
	if err != nil {
		return err
	}
	return s.changeAlone(ctx, "vendor_checks", func(tx *Tx) error {
		payment, err := lockVendorExpenses(ctx, tx, input)
		if err != nil {
			return err
		}
		if again, err := paidInOneVendorCheck(ctx, tx, input); err != nil || again {
			return err
		}
		if err := payment.checkPayable(book); err != nil {
			return err
		}
		id, err := s.openVendorCheck(ctx, tx, book, input.Vendor, input.Month)
		if err != nil {
			return err
		}
		now := s.timestamp()
		if err := payTogether(ctx, tx, payment.lines, paidOn, now); err != nil {
			return err
		}
		for _, line := range payment.lines {
			if _, err := tx.ExecContext(ctx,
				`INSERT INTO vendor_check_lines (check_id, expense_id, ticked, paid, amount, expected_pay_on) VALUES (?, ?, TRUE, TRUE, ?, ?)
				 ON CONFLICT (check_id, expense_id) DO UPDATE SET ticked = TRUE, paid = TRUE, amount = excluded.amount, expected_pay_on = excluded.expected_pay_on`,
				id, line.expenseID, line.amount, line.expectedPayOn); err != nil {
				return fmt.Errorf("record paid vendor line: %w", err)
			}
		}
		if _, err := tx.ExecContext(ctx, `UPDATE vendor_checks SET statement_total = ?, method = ?, paid_on = ?, paid_at = ?, updated_at = ? WHERE id = ?`,
			input.Total, input.Method, paidOn, now, now, id); err != nil {
			return fmt.Errorf("mark vendor check paid: %w", err)
		}
		return nil
	})
}

func lockVendorExpenses(ctx context.Context, tx *Tx, input VendorCheckPayInput) (lockedPayout, error) {
	payment := lockedPayout{payee: input.Vendor, total: input.Total}
	agreed := map[int64]int64{}
	ids := []int64{}
	for _, expense := range input.Expenses {
		agreed[expense.ID] = expense.Amount
		ids = append(ids, expense.ID)
	}
	err := eachRow(ctx, tx, "vendor expenses",
		`SELECT e.id, e.case_id, e.payee, e.amount, e.paid = 1, COALESCE(e.paid_on, ''), COALESCE(e.expected_pay_on, '')
		 FROM case_expenses e WHERE e.id = ANY(?) AND `+notOfSample("e.case_id")+` ORDER BY e.id FOR UPDATE`, []any{ids},
		func(row rowScanner) error {
			var line payoutLine
			err := row.Scan(&line.expenseID, &line.caseID, &line.payee, &line.amount, &line.paid, &line.paidOn, &line.expectedPayOn)
			line.agreed = agreed[line.expenseID]
			payment.lines = append(payment.lines, line)
			return err
		})
	return payment, err
}

func paidInOneVendorCheck(ctx context.Context, tx *Tx, input VendorCheckPayInput) (bool, error) {
	ids := []int64{}
	for _, expense := range input.Expenses {
		ids = append(ids, expense.ID)
	}
	var found bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM vendor_check_lines l JOIN vendor_checks k ON k.id = l.check_id JOIN case_expenses e ON e.id = l.expense_id
		 WHERE k.paid_at IS NOT NULL AND l.paid AND e.paid = 1 AND k.month = ? AND k.statement_total = ?
		 GROUP BY k.id HAVING COUNT(*) = ? AND BOOL_AND(l.expense_id = ANY(?)))`, input.Month, input.Total, len(ids), ids).Scan(&found); err != nil {
		return false, fmt.Errorf("find the same vendor payment: %w", err)
	}
	return found, nil
}

func (s *Store) UndoVendorCheck(ctx context.Context, id int64) (month, vendor string, err error) {
	book, err := s.crewPayeeBook(ctx)
	if err != nil {
		return "", "", err
	}
	err = s.changeAlone(ctx, "vendor_checks", func(tx *Tx) error {
		payment := lockedPayout{}
		if err := tx.QueryRowContext(ctx, `SELECT vendor, month, COALESCE(statement_total, 0), COALESCE(paid_on, '') FROM vendor_checks WHERE id = ?`, id).
			Scan(&vendor, &month, &payment.total, &payment.paidOn); err != nil {
			return notFoundIfNoRows(err)
		}
		if payment.paidOn == "" {
			return nil
		}
		if err := payment.addPaidVendorLines(ctx, tx, id); err != nil {
			return err
		}
		now := s.timestamp()
		if err := payment.unpay(ctx, tx, now); err != nil {
			return err
		}
		if err := mergeOpenVendorChecks(ctx, tx, book, vendor, month, id); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE vendor_check_lines SET paid = FALSE, amount = 0, expected_pay_on = '' WHERE check_id = ?`, id); err != nil {
			return fmt.Errorf("undo paid vendor lines: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE vendor_checks SET method = '', paid_on = NULL, paid_at = NULL, updated_at = ? WHERE id = ?`, now, id); err != nil {
			return fmt.Errorf("undo vendor check: %w", err)
		}
		return nil
	})
	return month, vendor, err
}

func (payout *lockedPayout) addPaidVendorLines(ctx context.Context, tx *Tx, checkID int64) error {
	return eachRow(ctx, tx, "paid vendor lines",
		`SELECT e.id, e.case_id, l.amount, e.paid = 1, COALESCE(e.paid_on, ''), l.expected_pay_on
		 FROM vendor_check_lines l JOIN case_expenses e ON e.id = l.expense_id WHERE l.check_id = ? AND l.paid ORDER BY e.id FOR UPDATE OF e`, []any{checkID},
		func(row rowScanner) error {
			var line payoutLine
			err := row.Scan(&line.expenseID, &line.caseID, &line.agreed, &line.paid, &line.paidOn, &line.keptPayOn)
			payout.lines = append(payout.lines, line)
			return err
		})
}

func mergeOpenVendorChecks(ctx context.Context, tx *Tx, book domain.PayeeBook, vendor, month string, into int64) error {
	open, err := openVendorCheckIDs(ctx, tx, book, vendor, month)
	if err != nil || len(open) == 0 {
		return err
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO vendor_check_lines (check_id, expense_id, ticked, vendor_amount) SELECT ?, expense_id, ticked, vendor_amount FROM vendor_check_lines WHERE check_id = ANY(?) ON CONFLICT DO NOTHING`, into, open); err != nil {
		return fmt.Errorf("merge vendor check lines: %w", err)
	}
	return dropOpenVendorChecks(ctx, tx, book, vendor, month, into)
}
