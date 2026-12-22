package store

import (
	"context"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type AdvanceBillInput struct {
	Name       string  `json:"name"`
	ExpenseIDs []int64 `json:"expenseIds"`
}

const (
	defaultAdvanceName  = "代墊款"
	maxAdvanceNameRunes = 40
	maxAdvanceRequests  = 50
)

func nonNil[T any](items []T) []T {
	if items == nil {
		return []T{}
	}
	return items
}

func (input AdvanceBillInput) normalized() (AdvanceBillInput, error) {
	input.Name = strings.TrimSpace(input.Name)
	if input.Name == "" {
		input.Name = defaultAdvanceName
	}
	if utf8.RuneCountInString(input.Name) > maxAdvanceNameRunes {
		return input, fmt.Errorf("%w: advance request name is too long", ErrInvalid)
	}
	seen := map[int64]bool{}
	ids := []int64{}
	for _, id := range input.ExpenseIDs {
		if !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 || len(ids) > maxBulkExpenses {
		return input, fmt.Errorf("%w: choose the advances to bill", ErrInvalid)
	}
	input.ExpenseIDs = ids
	return input, nil
}

func (s *Store) ListAdvances(ctx context.Context, caseID int64) ([]PaymentMilestone, error) {
	milestones, err := s.listMilestones(ctx, caseID, MilestoneAdvance)
	if err != nil {
		return nil, err
	}
	return s.withAdvanceItems(ctx, caseID, milestones)
}

func (s *Store) withAdvanceItems(ctx context.Context, caseID int64, milestones []PaymentMilestone) ([]PaymentMilestone, error) {
	if len(milestones) == 0 {
		return milestones, nil
	}
	items, err := advanceItemsByMilestone(ctx, s.db, caseID)
	if err != nil {
		return nil, err
	}
	for i := range milestones {
		milestones[i].AdvanceItems = nonNil(items[milestones[i].ID])
	}
	return milestones, nil
}

func (s *Store) UnbilledAdvances(ctx context.Context, caseID int64) ([]Expense, error) {
	expenses, err := s.ListExpenses(ctx, caseID)
	if err != nil {
		return nil, err
	}
	unbilled := []Expense{}
	for i := len(expenses) - 1; i >= 0; i-- {
		if expenses[i].Reimbursable && expenses[i].AdvanceID == nil {
			unbilled = append(unbilled, expenses[i])
		}
	}
	return unbilled, nil
}

func advanceItemsByMilestone(ctx context.Context, q queryer, caseID int64) (map[int64][]domain.SettlementAdvance, error) {
	rows, err := q.QueryContext(ctx,
		`SELECT advance_milestone_id, spent_on, payee, note, amount FROM case_expenses
		 WHERE case_id = ? AND advance_milestone_id IS NOT NULL ORDER BY spent_on, id`, caseID)
	if err != nil {
		return nil, fmt.Errorf("list advance items: %w", err)
	}
	defer func() { _ = rows.Close() }()
	items := map[int64][]domain.SettlementAdvance{}
	for rows.Next() {
		var milestoneID int64
		var item domain.SettlementAdvance
		if err := rows.Scan(&milestoneID, &item.SpentOn, &item.Payee, &item.Note, &item.Amount); err != nil {
			return nil, fmt.Errorf("scan advance item: %w", err)
		}
		items[milestoneID] = append(items[milestoneID], item)
	}
	return items, rows.Err()
}

func settlementAdvances(ctx context.Context, q queryer, caseIDs []int64, inputs map[int64]*settlementInputs) error {
	return eachRow(ctx, q, "settlement advances",
		`SELECT case_id, spent_on, payee, note, amount FROM case_expenses WHERE case_id = ANY(?) AND reimbursable ORDER BY case_id, spent_on, id`,
		[]any{caseIDs},
		func(row rowScanner) error {
			var caseID int64
			var advance domain.SettlementAdvance
			if err := row.Scan(&caseID, &advance.SpentOn, &advance.Payee, &advance.Note, &advance.Amount); err != nil {
				return err
			}
			inputs[caseID].advances = append(inputs[caseID].advances, advance)
			return nil
		})
}

func (s *Store) BillAdvances(ctx context.Context, caseID int64, input AdvanceBillInput) (PaymentMilestone, error) {
	input, err := input.normalized()
	if err != nil {
		return PaymentMilestone{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		total, err := lockUnbilledAdvances(ctx, tx, caseID, input.ExpenseIDs)
		if err != nil {
			return err
		}
		var count int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM payment_milestones WHERE case_id = ? AND kind = ?`, caseID, MilestoneAdvance).Scan(&count); err != nil {
			return fmt.Errorf("count advance requests: %w", err)
		}
		if count >= maxAdvanceRequests {
			return fmt.Errorf("%w: too many advance requests", ErrInvalid)
		}
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO payment_milestones (case_id, position, name, amount, kind) VALUES (?, ?, ?, ?, ?) RETURNING id`,
			caseID, count, input.Name, total, MilestoneAdvance).Scan(&id); err != nil {
			return fmt.Errorf("insert advance request: %w", err)
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE case_expenses SET advance_milestone_id = ? WHERE id = ANY(?)`, id, input.ExpenseIDs); err != nil {
			return fmt.Errorf("link advances: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, id)
}

func lockUnbilledAdvances(ctx context.Context, tx *Tx, caseID int64, ids []int64) (int64, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT id, amount FROM case_expenses
		 WHERE id = ANY(?) AND case_id = ? AND reimbursable AND advance_milestone_id IS NULL FOR UPDATE`, ids, caseID)
	if err != nil {
		return 0, fmt.Errorf("lock advances: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var total int64
	found := 0
	for rows.Next() {
		var id, amount int64
		if err := rows.Scan(&id, &amount); err != nil {
			return 0, fmt.Errorf("scan advance: %w", err)
		}
		total += amount
		found++
	}
	if err := rows.Err(); err != nil {
		return 0, fmt.Errorf("iterate advances: %w", err)
	}
	if found != len(ids) {
		return 0, fmt.Errorf("%w: only unbilled advances of this case can be billed", ErrInvalid)
	}
	return total, nil
}

func (s *Store) DeleteMilestone(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		var kind MilestoneKind
		var requested, paid, agreed bool
		err := tx.QueryRowContext(ctx,
			`SELECT case_id, kind, requested_at IS NOT NULL, paid_at IS NOT NULL OR paid_amount > 0, design_agreement_id IS NOT NULL FROM payment_milestones WHERE id = ? FOR UPDATE`, id).
			Scan(&caseID, &kind, &requested, &paid, &agreed)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		switch kind {
		case MilestoneDesign:
			if agreed {
				return fmt.Errorf("%w: a signed installment only changes with a new version", ErrWrongState)
			}
			if requested || paid {
				return fmt.Errorf("%w: a requested design fee cannot be deleted", ErrWrongState)
			}
		case MilestoneAdvance:
			if paid {
				return fmt.Errorf("%w: a paid advance request cannot be deleted", ErrWrongState)
			}
			if err := unlinkAdvanceRequest(ctx, tx, id, s.timestamp()); err != nil {
				return err
			}
		default:
			return fmt.Errorf("%w: only design fees can be deleted one by one", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM payment_milestones WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete milestone: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func unlinkAdvanceRequest(ctx context.Context, tx *Tx, id int64, now string) error {
	if _, err := tx.ExecContext(ctx, `UPDATE case_expenses SET advance_milestone_id = NULL WHERE advance_milestone_id = ?`, id); err != nil {
		return fmt.Errorf("unlink advances: %w", err)
	}
	return revokeShareLinks(ctx, tx, SharePayment, id, now)
}
