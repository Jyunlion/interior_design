package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type ExpenseInput struct {
	SpentOn  string  `json:"spentOn"`
	Payee    string  `json:"payee"`
	Trade    string  `json:"trade"`
	Amount   int64   `json:"amount"`
	Note     string  `json:"note"`
	Paid     bool    `json:"paid"`
	PaidOn   string  `json:"paidOn"`
	PhotoIDs []int64 `json:"photoIds"`

	Reimbursable  bool   `json:"reimbursable"`
	ExpectedPayOn string `json:"expectedPayOn"`
	InvoiceNo     string `json:"invoiceNo"`
}

type Expense struct {
	ID     int64 `json:"id"`
	CaseID int64 `json:"caseId"`
	ExpenseInput
	AdvanceID *int64    `json:"advanceId"`
	CreatedAt time.Time `json:"createdAt"`

	LaborReceipt *LaborReceiptMark `json:"laborReceipt,omitempty"`
	MayWithhold  bool              `json:"mayWithhold,omitempty"`
	SameDay      *SameDayPayments  `json:"sameDay,omitempty"`
}

func (input ExpenseInput) normalized() (ExpenseInput, error) {
	input.SpentOn = strings.TrimSpace(input.SpentOn)
	input.Payee = strings.TrimSpace(input.Payee)
	input.Trade = strings.TrimSpace(input.Trade)
	input.Note = strings.TrimSpace(input.Note)
	if _, err := time.Parse(time.DateOnly, input.SpentOn); err != nil {
		return input, fmt.Errorf("%w: expense date must be YYYY-MM-DD", ErrInvalid)
	}
	if input.Payee == "" {
		return input, fmt.Errorf("%w: expense payee is required", ErrInvalid)
	}
	if input.Amount <= 0 {
		return input, fmt.Errorf("%w: expense amount must be positive", ErrInvalid)
	}
	invoiceNo, err := normalizeInputInvoiceNo(input.InvoiceNo)
	if err != nil {
		return input, err
	}
	input.InvoiceNo = invoiceNo
	input.PaidOn = strings.TrimSpace(input.PaidOn)
	input.ExpectedPayOn = strings.TrimSpace(input.ExpectedPayOn)
	if !input.Paid {
		input.PaidOn = ""
		return input, input.checkExpectedPayOn()
	}
	input.ExpectedPayOn = ""
	if input.PaidOn != "" {
		if _, err := time.Parse(time.DateOnly, input.PaidOn); err != nil {
			return input, fmt.Errorf("%w: expense paid date must be YYYY-MM-DD", ErrInvalid)
		}
	}
	return input, nil
}

func (input ExpenseInput) checkExpectedPayOn() error {
	if input.ExpectedPayOn == "" {
		return nil
	}
	if _, err := time.Parse(time.DateOnly, input.ExpectedPayOn); err != nil {
		return fmt.Errorf("%w: expected pay date must be YYYY-MM-DD", ErrInvalid)
	}
	if input.ExpectedPayOn < input.SpentOn {
		return fmt.Errorf("%w: expected pay date cannot be before the expense date", ErrInvalid)
	}
	return nil
}

func (input ExpenseInput) checkPaidOn(today string) error {
	if input.PaidOn > today {
		return fmt.Errorf("%w: expense paid date cannot be in the future", ErrInvalid)
	}
	return nil
}

func (s *Store) today() string {
	return s.Now().In(domain.Taipei).Format(time.DateOnly)
}

func nullableDate(value string) any {
	if value == "" {
		return nil
	}
	return value
}

var expenseColumns = `id, case_id, spent_on, payee, trade, amount, note, paid, COALESCE(paid_on, ''), created_at, reimbursable, advance_milestone_id, COALESCE(expected_pay_on, ''), invoice_no, ` + laborReceiptColumns("case_expenses.id")

func scanExpense(row interface{ Scan(...any) error }) (Expense, error) {
	var expense Expense
	var createdAt string
	var paid int
	var advanceID sql.NullInt64
	var receipt LaborReceiptMark
	err := row.Scan(&expense.ID, &expense.CaseID, &expense.SpentOn, &expense.Payee, &expense.Trade, &expense.Amount, &expense.Note, &paid, &expense.PaidOn, &createdAt,
		&expense.Reimbursable, &advanceID, &expense.ExpectedPayOn, &expense.InvoiceNo, &receipt.ID, &receipt.Returned)
	if err != nil {
		return Expense{}, err
	}
	expense.Paid = paid == 1
	expense.LaborReceipt = receipt.of(expense.Payee, expense.InvoiceNo, expense.Paid)
	expense.MayWithhold = !expense.Paid && paidWithoutInvoice(expense.Payee, expense.InvoiceNo)
	if advanceID.Valid {
		expense.AdvanceID = &advanceID.Int64
	}
	expense.CreatedAt = mustParseTime(createdAt)
	expense.PhotoIDs = []int64{}
	return expense, nil
}

func (s *Store) ListExpenses(ctx context.Context, caseID int64) ([]Expense, error) {
	return listOfCase(ctx, s, caseID, s.listExpenses)
}

func (s *Store) listExpenses(ctx context.Context, scope caseScope) (byCase[Expense], error) {
	where, args := scope.filter("case_id")
	photos, err := photoIDsByOwner(ctx, s.db, photoOwnerExpense, scope)
	if err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+expenseColumns+` FROM case_expenses WHERE `+where+` ORDER BY spent_on DESC, id DESC`, args...)
	if err != nil {
		return nil, fmt.Errorf("list expenses: %w", err)
	}
	defer func() { _ = rows.Close() }()
	expenses := byCase[Expense]{}
	for rows.Next() {
		expense, err := scanExpense(rows)
		if err != nil {
			return nil, fmt.Errorf("scan expense: %w", err)
		}
		expense.PhotoIDs = nonNilIDs(photos[expense.ID])
		expenses.add(expense.CaseID, expense)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate expenses: %w", err)
	}
	return expenses, nil
}

func (s *Store) getExpense(ctx context.Context, id int64) (Expense, error) {
	expense, err := scanExpense(s.db.QueryRowContext(ctx, `SELECT `+expenseColumns+` FROM case_expenses WHERE id = ?`, id))
	if err != nil {
		return Expense{}, notFoundIfNoRows(err)
	}
	expense.PhotoIDs, err = photoIDsFor(ctx, s.db, photoOwnerExpense, id)
	if err != nil {
		return Expense{}, err
	}
	return expense, nil
}

func (s *Store) CreateExpense(ctx context.Context, caseID int64, input ExpenseInput, key string) (Expense, error) {
	form := sentForm{kind: formExpense, caseID: caseID, targetID: caseID, key: key, content: input}
	input, err := s.newExpenseInput(input)
	if err != nil {
		return Expense{}, err
	}
	id, err := s.createOnce(ctx, form, func(tx *Tx) (int64, error) {
		return s.addExpense(ctx, tx, caseID, input)
	})
	if err != nil {
		return Expense{}, err
	}
	return answer(s, Expense{ID: id}, func() (Expense, error) { return s.getExpense(ctx, id) })
}

func (s *Store) addExpense(ctx context.Context, tx *Tx, caseID int64, input ExpenseInput) (int64, error) {
	now := s.timestamp()
	id, err := insertExpense(ctx, tx, caseID, input, now)
	if err != nil {
		return 0, err
	}
	return id, touchCase(ctx, tx, caseID, now)
}

func (s *Store) newExpenseInput(input ExpenseInput) (ExpenseInput, error) {
	input, err := input.normalized()
	if err != nil {
		return input, err
	}
	today := s.today()
	if err := input.checkPaidOn(today); err != nil {
		return input, err
	}
	if input.Paid && input.PaidOn == "" {
		input.PaidOn = today
	}
	return input, nil
}

func insertExpense(ctx context.Context, tx *Tx, caseID int64, input ExpenseInput, now string) (int64, error) {
	var id int64
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO case_expenses (case_id, spent_on, payee, trade, amount, note, paid, paid_on, created_at, reimbursable, expected_pay_on, invoice_no)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		caseID, input.SpentOn, input.Payee, input.Trade, input.Amount, input.Note, boolToInt(input.Paid), nullableDate(input.PaidOn), now, input.Reimbursable,
		nullableDate(input.ExpectedPayOn), input.InvoiceNo).Scan(&id); err != nil {
		return 0, fmt.Errorf("insert expense: %w", err)
	}
	if err := attachPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerExpense, id); err != nil {
		return 0, err
	}
	return id, nil
}

func (s *Store) UpdateExpense(ctx context.Context, id int64, input ExpenseInput) (Expense, error) {
	input, err := input.normalized()
	if err != nil {
		return Expense{}, err
	}
	today := s.today()
	if err := input.checkPaidOn(today); err != nil {
		return Expense{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, err := expenseCase(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := checkBilledAdvanceUnchanged(ctx, tx, id, input); err != nil {
			return err
		}
		if input.Paid {
			tx.later(`INSERT INTO crew_pay_notices (expense_id) SELECT id FROM case_expenses WHERE id = ? AND paid = 0 ON CONFLICT (expense_id) DO UPDATE SET by_cash = FALSE, settled_at = NULL`, id)
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE case_expenses SET spent_on = ?, payee = ?, trade = ?, amount = ?, note = ?, paid = ?,
			 paid_on = CASE WHEN ? = 1 THEN COALESCE(CAST(? AS TEXT), paid_on, CAST(? AS TEXT)) END,
			 reimbursable = ?, expected_pay_on = ?, invoice_no = ?
			 WHERE id = ?`,
			input.SpentOn, input.Payee, input.Trade, input.Amount, input.Note, boolToInt(input.Paid),
			boolToInt(input.Paid), nullableDate(input.PaidOn), today, input.Reimbursable, nullableDate(input.ExpectedPayOn), input.InvoiceNo, id); err != nil {
			return fmt.Errorf("update expense: %w", err)
		}
		if err := detachExpensePhotos(ctx, tx, id); err != nil {
			return err
		}
		if err := attachPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerExpense, id); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return Expense{}, err
	}
	return s.getExpense(ctx, id)
}

func (s *Store) DeleteExpense(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		caseID, err := expenseCase(ctx, tx, id)
		if err != nil {
			return err
		}
		var billed bool
		if err := tx.QueryRowContext(ctx, `SELECT advance_milestone_id IS NOT NULL FROM case_expenses WHERE id = ?`, id).Scan(&billed); err != nil {
			return fmt.Errorf("check billed advance: %w", err)
		}
		if billed {
			return fmt.Errorf("%w: a billed advance cannot be deleted", ErrWrongState)
		}
		if err := detachExpensePhotos(ctx, tx, id); err != nil {
			return err
		}
		if err := reopenExpenseCrewClaims(ctx, tx, id); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM case_expenses WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete expense: %w", err)
		}
		if _, err := tx.ExecContext(ctx, dropEmptyLaborReceipts); err != nil {
			return fmt.Errorf("drop empty labor receipts: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func expenseCase(ctx context.Context, tx *Tx, id int64) (int64, error) {
	var caseID int64
	if err := tx.QueryRowContext(ctx, `SELECT case_id FROM case_expenses WHERE id = ? FOR UPDATE`, id).Scan(&caseID); err != nil {
		return 0, notFoundIfNoRows(err)
	}
	return caseID, nil
}

func checkBilledAdvanceUnchanged(ctx context.Context, tx *Tx, id int64, input ExpenseInput) error {
	var billed bool
	var amount int64
	if err := tx.QueryRowContext(ctx,
		`SELECT advance_milestone_id IS NOT NULL, amount FROM case_expenses WHERE id = ?`, id).Scan(&billed, &amount); err != nil {
		return fmt.Errorf("check billed advance: %w", err)
	}
	if billed && (amount != input.Amount || !input.Reimbursable) {
		return fmt.Errorf("%w: a billed advance cannot change its amount", ErrWrongState)
	}
	return nil
}

func detachExpensePhotos(ctx context.Context, tx *Tx, id int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE photos SET expense_id = NULL WHERE expense_id = ?`, id); err != nil {
		return fmt.Errorf("detach expense photos: %w", err)
	}
	return nil
}

const maxBulkExpenses = 500

type MarkExpensesPaidInput struct {
	IDs    []int64 `json:"ids"`
	PaidOn string  `json:"paidOn"`
}

func (input MarkExpensesPaidInput) paidOn(today string) (string, error) {
	paidOn := strings.TrimSpace(input.PaidOn)
	if paidOn == "" {
		return today, nil
	}
	if _, err := time.Parse(time.DateOnly, paidOn); err != nil {
		return "", fmt.Errorf("%w: expense paid date must be YYYY-MM-DD", ErrInvalid)
	}
	if paidOn > today {
		return "", fmt.Errorf("%w: expense paid date cannot be in the future", ErrInvalid)
	}
	return paidOn, nil
}

func (s *Store) MarkExpensesPaid(ctx context.Context, input MarkExpensesPaidInput) (int64, error) {
	if len(input.IDs) == 0 || len(input.IDs) > maxBulkExpenses {
		return 0, fmt.Errorf("%w: choose between 1 and 500 expenses", ErrInvalid)
	}
	paidOn, err := input.paidOn(s.today())
	if err != nil {
		return 0, err
	}
	marked := []int64{}
	err = s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		touched := map[int64]bool{}
		for _, id := range input.IDs {
			caseID, changed, err := markExpensePaid(ctx, tx, id, paidOn)
			if err != nil {
				return err
			}
			if !changed {
				continue
			}
			marked = append(marked, id)
			if !touched[caseID] {
				touched[caseID] = true
				if err := touchCase(ctx, tx, caseID, now); err != nil {
					return err
				}
			}
		}
		expectPayNotices(tx, marked, false)
		return nil
	})
	return int64(len(marked)), err
}

func markExpensePaid(ctx context.Context, tx *Tx, id int64, paidOn string) (caseID int64, marked bool, err error) {
	err = tx.QueryRowContext(ctx, `UPDATE case_expenses SET paid = 1, paid_on = ?, expected_pay_on = NULL WHERE id = ? AND paid = 0 RETURNING case_id`, paidOn, id).Scan(&caseID)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, false, nil
	}
	if err != nil {
		return 0, false, fmt.Errorf("mark expense paid: %w", err)
	}
	return caseID, true, nil
}
