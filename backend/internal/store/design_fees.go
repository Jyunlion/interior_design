package store

import (
	"context"
	"fmt"
	"strings"
)

const maxDesignFees = 10

func (s *Store) AddDesignFee(ctx context.Context, caseID int64, input MilestoneInput) (PaymentMilestone, error) {
	input.Name = strings.TrimSpace(input.Name)
	if input.Name == "" || input.Amount <= 0 {
		return PaymentMilestone{}, fmt.Errorf("%w: design fee needs a name and a positive amount", ErrInvalid)
	}
	var id int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		var count int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM payment_milestones WHERE case_id = ? AND kind = ?`, caseID, MilestoneDesign).Scan(&count); err != nil {
			return fmt.Errorf("count design fees: %w", err)
		}
		if count >= maxDesignFees {
			return fmt.Errorf("%w: too many design fees", ErrInvalid)
		}
		err := tx.QueryRowContext(ctx,
			`INSERT INTO payment_milestones (case_id, position, name, amount, kind) VALUES (?, ?, ?, ?, ?) RETURNING id`,
			caseID, count, input.Name, input.Amount, MilestoneDesign).Scan(&id)
		if err != nil {
			return fmt.Errorf("insert design fee: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, id)
}

func (s *Store) DeleteDesignFee(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		var kind MilestoneKind
		var requested, paid bool
		err := tx.QueryRowContext(ctx,
			`SELECT case_id, kind, requested_at IS NOT NULL, paid_at IS NOT NULL FROM payment_milestones WHERE id = ? FOR UPDATE`, id).
			Scan(&caseID, &kind, &requested, &paid)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if kind != MilestoneDesign {
			return fmt.Errorf("%w: only design fees can be deleted one by one", ErrWrongState)
		}
		if requested || paid {
			return fmt.Errorf("%w: a requested design fee cannot be deleted", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM payment_milestones WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete design fee: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}
