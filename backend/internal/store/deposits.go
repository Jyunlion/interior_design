package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	maxDepositPayeeRunes = 40
	maxDepositNoteRunes  = 200
)

type DepositInput struct {
	Payee            string `json:"payee"`
	Amount           int64  `json:"amount"`
	PaidOn           string `json:"paidOn"`
	ExpectedRefundOn string `json:"expectedRefundOn"`
	Note             string `json:"note"`
}

type DepositRefundInput struct {
	RefundedOn     string `json:"refundedOn"`
	RefundedAmount int64  `json:"refundedAmount"`
}

type Deposit struct {
	ID     int64 `json:"id"`
	CaseID int64 `json:"caseId"`
	DepositInput
	RefundedOn     string    `json:"refundedOn"`
	RefundedAmount int64     `json:"refundedAmount"`
	Overdue        bool      `json:"overdue"`
	ExpenseID      *int64    `json:"expenseId"`
	CreatedAt      time.Time `json:"createdAt"`
}

type DepositDue struct {
	DepositID        int64  `json:"depositId"`
	CaseID           int64  `json:"caseId"`
	CaseName         string `json:"caseName"`
	Payee            string `json:"payee"`
	Amount           int64  `json:"amount"`
	PaidOn           string `json:"paidOn"`
	ExpectedRefundOn string `json:"expectedRefundOn"`
	Overdue          bool   `json:"overdue"`
}

type DepositMove struct {
	DepositID int64  `json:"depositId"`
	CaseID    int64  `json:"caseId"`
	CaseName  string `json:"caseName"`
	Payee     string `json:"payee"`
	On        string `json:"on"`
	Amount    int64  `json:"amount"`
	Refund    bool   `json:"refund"`
	Withheld  int64  `json:"withheld"`
	Note      string `json:"note"`
}

func isDepositDate(value string) bool {
	_, err := time.Parse(time.DateOnly, value)
	return err == nil
}

func (input DepositInput) normalized() (DepositInput, error) {
	input.Payee = strings.TrimSpace(input.Payee)
	input.PaidOn = strings.TrimSpace(input.PaidOn)
	input.ExpectedRefundOn = strings.TrimSpace(input.ExpectedRefundOn)
	input.Note = strings.TrimSpace(input.Note)
	if input.Payee == "" || utf8.RuneCountInString(input.Payee) > maxDepositPayeeRunes {
		return input, fmt.Errorf("%w: deposit payee is required and at most 40 characters", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Note) > maxDepositNoteRunes {
		return input, fmt.Errorf("%w: deposit note is too long", ErrInvalid)
	}
	if input.Amount <= 0 {
		return input, fmt.Errorf("%w: deposit amount must be positive", ErrInvalid)
	}
	if !isDepositDate(input.PaidOn) {
		return input, fmt.Errorf("%w: deposit paid date must be YYYY-MM-DD", ErrInvalid)
	}
	if input.ExpectedRefundOn != "" {
		if !isDepositDate(input.ExpectedRefundOn) {
			return input, fmt.Errorf("%w: expected refund date must be YYYY-MM-DD", ErrInvalid)
		}
		if input.ExpectedRefundOn < input.PaidOn {
			return input, fmt.Errorf("%w: expected refund date must not be before the paid date", ErrInvalid)
		}
	}
	return input, nil
}

func depositOverdue(expectedRefundOn, refundedOn, today string) bool {
	return refundedOn == "" && expectedRefundOn != "" && expectedRefundOn < today
}

const depositColumns = `id, case_id, payee, amount, paid_on, expected_refund_on, note, refunded_on, refunded_amount, created_at, expense_id`

func scanDeposit(row interface{ Scan(...any) error }, today string) (Deposit, error) {
	var deposit Deposit
	var createdAt string
	var expenseID sql.NullInt64
	err := row.Scan(&deposit.ID, &deposit.CaseID, &deposit.Payee, &deposit.Amount, &deposit.PaidOn, &deposit.ExpectedRefundOn, &deposit.Note,
		&deposit.RefundedOn, &deposit.RefundedAmount, &createdAt, &expenseID)
	if err != nil {
		return Deposit{}, err
	}
	if expenseID.Valid {
		deposit.ExpenseID = &expenseID.Int64
	}
	deposit.CreatedAt = mustParseTime(createdAt)
	deposit.Overdue = depositOverdue(deposit.ExpectedRefundOn, deposit.RefundedOn, today)
	return deposit, nil
}

func (s *Store) ListDeposits(ctx context.Context, caseID int64) ([]Deposit, error) {
	return listOfCase(ctx, s, caseID, s.listDeposits)
}

func (s *Store) listDeposits(ctx context.Context, scope caseScope) (byCase[Deposit], error) {
	where, args := scope.filter("case_id")
	today := s.today()
	deposits := byCase[Deposit]{}
	err := eachRow(ctx, s.db, "deposits",
		`SELECT `+depositColumns+` FROM case_deposits WHERE `+where+` ORDER BY refunded_on <> '', paid_on DESC, id DESC`, args,
		func(row rowScanner) error {
			deposit, err := scanDeposit(row, today)
			if err == nil {
				deposits.add(deposit.CaseID, deposit)
			}
			return err
		})
	return deposits, err
}

func (s *Store) GetDeposit(ctx context.Context, id int64) (Deposit, error) {
	deposit, err := scanDeposit(s.db.QueryRowContext(ctx, `SELECT `+depositColumns+` FROM case_deposits WHERE id = ?`, id), s.today())
	if err != nil {
		return Deposit{}, notFoundIfNoRows(err)
	}
	return deposit, nil
}

func (s *Store) CreateDeposit(ctx context.Context, caseID int64, input DepositInput, key string) (Deposit, error) {
	form := sentForm{kind: formDeposit, caseID: caseID, targetID: caseID, key: key, content: input}
	input, err := input.normalized()
	if err != nil {
		return Deposit{}, err
	}
	id, err := s.createOnce(ctx, form, func(tx *Tx) (int64, error) {
		var id int64
		now := s.timestamp()
		err := tx.QueryRowContext(ctx,
			`INSERT INTO case_deposits (case_id, payee, amount, paid_on, expected_refund_on, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			caseID, input.Payee, input.Amount, input.PaidOn, input.ExpectedRefundOn, input.Note, now).Scan(&id)
		if err != nil {
			return 0, fmt.Errorf("insert deposit: %w", err)
		}
		return id, touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return Deposit{}, err
	}
	return s.GetDeposit(ctx, id)
}

type lockedDeposit struct {
	caseID         int64
	amount         int64
	paidOn         string
	refundedOn     string
	refundedAmount int64
	expenseID      sql.NullInt64
}

func lockDeposit(ctx context.Context, tx *Tx, id int64) (lockedDeposit, error) {
	var d lockedDeposit
	err := tx.QueryRowContext(ctx, `SELECT case_id, amount, paid_on, refunded_on, refunded_amount, expense_id FROM case_deposits WHERE id = ? FOR UPDATE`, id).
		Scan(&d.caseID, &d.amount, &d.paidOn, &d.refundedOn, &d.refundedAmount, &d.expenseID)
	if err != nil {
		return lockedDeposit{}, notFoundIfNoRows(err)
	}
	return d, nil
}

func (d lockedDeposit) keepsDeduction(amount, refundedAmount int64, refunded bool) error {
	if d.expenseID.Valid && (!refunded || d.refundedOn == "" || amount-refundedAmount != d.amount-d.refundedAmount) {
		return fmt.Errorf("%w: the deposit deduction is recorded as an expense", ErrWrongState)
	}
	return nil
}

func (s *Store) UpdateDeposit(ctx context.Context, id int64, input DepositInput) (Deposit, error) {
	input, err := input.normalized()
	if err != nil {
		return Deposit{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		current, err := lockDeposit(ctx, tx, id)
		if err != nil {
			return err
		}
		if current.refundedOn != "" {
			if err := current.keepsDeduction(input.Amount, current.refundedAmount, true); err != nil {
				return err
			}
			if input.Amount < current.refundedAmount {
				return fmt.Errorf("%w: deposit amount must not be less than the refunded amount", ErrInvalid)
			}
			if input.PaidOn > current.refundedOn {
				return fmt.Errorf("%w: deposit paid date must not be after the refund date", ErrInvalid)
			}
		}
		_, err = tx.ExecContext(ctx,
			`UPDATE case_deposits SET payee = ?, amount = ?, paid_on = ?, expected_refund_on = ?, note = ? WHERE id = ?`,
			input.Payee, input.Amount, input.PaidOn, input.ExpectedRefundOn, input.Note, id)
		if err != nil {
			return fmt.Errorf("update deposit: %w", err)
		}
		return touchCase(ctx, tx, current.caseID, s.timestamp())
	})
	if err != nil {
		return Deposit{}, err
	}
	return s.GetDeposit(ctx, id)
}

func (s *Store) RefundDeposit(ctx context.Context, id int64, input DepositRefundInput) (Deposit, error) {
	input.RefundedOn = strings.TrimSpace(input.RefundedOn)
	if !isDepositDate(input.RefundedOn) {
		return Deposit{}, fmt.Errorf("%w: refund date must be YYYY-MM-DD", ErrInvalid)
	}
	if input.RefundedOn > s.today() {
		return Deposit{}, fmt.Errorf("%w: refund date cannot be in the future", ErrInvalid)
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		current, err := lockDeposit(ctx, tx, id)
		if err != nil {
			return err
		}
		if input.RefundedOn < current.paidOn {
			return fmt.Errorf("%w: refund date must not be before the paid date", ErrInvalid)
		}
		if input.RefundedAmount < 0 || input.RefundedAmount > current.amount {
			return fmt.Errorf("%w: refunded amount must be between 0 and the deposit amount", ErrInvalid)
		}
		if err := current.keepsDeduction(current.amount, input.RefundedAmount, true); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `UPDATE case_deposits SET refunded_on = ?, refunded_amount = ? WHERE id = ?`, input.RefundedOn, input.RefundedAmount, id)
		if err != nil {
			return fmt.Errorf("refund deposit: %w", err)
		}
		return touchCase(ctx, tx, current.caseID, s.timestamp())
	})
	if err != nil {
		return Deposit{}, err
	}
	return s.GetDeposit(ctx, id)
}

func (s *Store) UndoDepositRefund(ctx context.Context, id int64) (Deposit, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		current, err := lockDeposit(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := current.keepsDeduction(current.amount, 0, false); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE case_deposits SET refunded_on = '', refunded_amount = 0 WHERE id = ?`, id); err != nil {
			return fmt.Errorf("undo deposit refund: %w", err)
		}
		return touchCase(ctx, tx, current.caseID, s.timestamp())
	})
	if err != nil {
		return Deposit{}, err
	}
	return s.GetDeposit(ctx, id)
}

func (s *Store) CreateDepositExpense(ctx context.Context, id int64, input ExpenseInput) (Deposit, error) {
	input, err := s.newExpenseInput(input)
	if err != nil {
		return Deposit{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		current, err := lockDeposit(ctx, tx, id)
		if err != nil {
			return err
		}
		if current.refundedOn == "" || current.refundedAmount >= current.amount {
			return fmt.Errorf("%w: only a refunded deposit with a deduction can become an expense", ErrWrongState)
		}
		if current.expenseID.Valid {
			return fmt.Errorf("%w: deposit deduction is already an expense", ErrWrongState)
		}
		now := s.timestamp()
		expenseID, err := insertExpense(ctx, tx, current.caseID, input, now)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE case_deposits SET expense_id = ? WHERE id = ?`, expenseID, id); err != nil {
			return fmt.Errorf("link deposit expense: %w", err)
		}
		return touchCase(ctx, tx, current.caseID, now)
	})
	if err != nil {
		return Deposit{}, err
	}
	return s.GetDeposit(ctx, id)
}

func (s *Store) DeleteDeposit(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		current, err := lockDeposit(ctx, tx, id)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM case_deposits WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete deposit: %w", err)
		}
		return touchCase(ctx, tx, current.caseID, s.timestamp())
	})
}

func (s *Store) listDepositsDue(ctx context.Context, activeOnly bool) ([]DepositDue, error) {
	today := s.today()
	due := []DepositDue{}
	err := eachRow(ctx, s.db, "deposits due",
		`SELECT d.id, c.id, c.name, d.payee, d.amount, d.paid_on, d.expected_refund_on
		 FROM case_deposits d JOIN `+realCases+` c ON c.id = d.case_id
		 WHERE d.refunded_on = '' AND (NOT ? OR c.archived_at IS NULL)
		 ORDER BY d.expected_refund_on = '', d.expected_refund_on, d.paid_on, d.id`, []any{activeOnly},
		func(row rowScanner) error {
			var d DepositDue
			if err := row.Scan(&d.DepositID, &d.CaseID, &d.CaseName, &d.Payee, &d.Amount, &d.PaidOn, &d.ExpectedRefundOn); err != nil {
				return err
			}
			d.Overdue = depositOverdue(d.ExpectedRefundOn, "", today)
			due = append(due, d)
			return nil
		})
	return due, err
}

func (s *Store) listDepositMoves(ctx context.Context, from, to string) ([]DepositMove, error) {
	moves := []DepositMove{}
	err := eachRow(ctx, s.db, "deposit moves",
		`SELECT d.id, c.id, c.name, d.payee, d.paid_on, d.amount, FALSE, 0, d.note
		 FROM case_deposits d JOIN `+realCases+` c ON c.id = d.case_id WHERE d.paid_on >= ? AND d.paid_on < ?
		 UNION ALL
		 SELECT d.id, c.id, c.name, d.payee, d.refunded_on, d.refunded_amount, TRUE, d.amount - d.refunded_amount, d.note
		 FROM case_deposits d JOIN `+realCases+` c ON c.id = d.case_id WHERE d.refunded_on <> '' AND d.refunded_on >= ? AND d.refunded_on < ?
		 ORDER BY 5, 7, 1`, []any{from, to, from, to},
		func(row rowScanner) error {
			var m DepositMove
			if err := row.Scan(&m.DepositID, &m.CaseID, &m.CaseName, &m.Payee, &m.On, &m.Amount, &m.Refund, &m.Withheld, &m.Note); err != nil {
				return err
			}
			moves = append(moves, m)
			return nil
		})
	return moves, err
}
