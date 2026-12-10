package store

import (
	"context"
	"fmt"
	"strings"
	"time"
)

type ExpenseInput struct {
	SpentOn string `json:"spentOn"`
	Payee   string `json:"payee"`
	Trade   string `json:"trade"`
	Amount  int64  `json:"amount"`
	Note    string `json:"note"`
	Paid    bool   `json:"paid"`
}

type Expense struct {
	ID     int64 `json:"id"`
	CaseID int64 `json:"caseId"`
	ExpenseInput
	CreatedAt time.Time `json:"createdAt"`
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
	return input, nil
}

const expenseColumns = `id, case_id, spent_on, payee, trade, amount, note, paid, created_at`

func scanExpense(row interface{ Scan(...any) error }) (Expense, error) {
	var expense Expense
	var createdAt string
	var paid int
	err := row.Scan(&expense.ID, &expense.CaseID, &expense.SpentOn, &expense.Payee, &expense.Trade, &expense.Amount, &expense.Note, &paid, &createdAt)
	if err != nil {
		return Expense{}, err
	}
	expense.Paid = paid == 1
	expense.CreatedAt = mustParseTime(createdAt)
	return expense, nil
}

func (s *Store) ListExpenses(ctx context.Context, caseID int64) ([]Expense, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+expenseColumns+` FROM case_expenses WHERE case_id = ? ORDER BY spent_on DESC, id DESC`, caseID)
	if err != nil {
		return nil, fmt.Errorf("list expenses: %w", err)
	}
	defer func() { _ = rows.Close() }()
	expenses := []Expense{}
	for rows.Next() {
		expense, err := scanExpense(rows)
		if err != nil {
			return nil, fmt.Errorf("scan expense: %w", err)
		}
		expenses = append(expenses, expense)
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
	return expense, nil
}

func (s *Store) CreateExpense(ctx context.Context, caseID int64, input ExpenseInput) (Expense, error) {
	input, err := input.normalized()
	if err != nil {
		return Expense{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		now := s.timestamp()
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO case_expenses (case_id, spent_on, payee, trade, amount, note, paid, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			caseID, input.SpentOn, input.Payee, input.Trade, input.Amount, input.Note, boolToInt(input.Paid), now).Scan(&id); err != nil {
			return fmt.Errorf("insert expense: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return Expense{}, err
	}
	return s.getExpense(ctx, id)
}

func (s *Store) UpdateExpense(ctx context.Context, id int64, input ExpenseInput) (Expense, error) {
	input, err := input.normalized()
	if err != nil {
		return Expense{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, err := expenseCase(ctx, tx, id)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE case_expenses SET spent_on = ?, payee = ?, trade = ?, amount = ?, note = ?, paid = ? WHERE id = ?`,
			input.SpentOn, input.Payee, input.Trade, input.Amount, input.Note, boolToInt(input.Paid), id); err != nil {
			return fmt.Errorf("update expense: %w", err)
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
		if _, err := tx.ExecContext(ctx, `DELETE FROM case_expenses WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete expense: %w", err)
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
