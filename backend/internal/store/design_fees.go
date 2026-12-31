package store

import (
	"context"
	"fmt"
	"strings"
)

const maxDesignFees = 10

func (s *Store) AddDesignFee(ctx context.Context, caseID int64, input MilestoneInput, key string) (PaymentMilestone, error) {
	form := sentForm{kind: formDesignFee, caseID: caseID, targetID: caseID, key: key, content: input}
	input.Name = strings.TrimSpace(input.Name)
	if input.Name == "" || input.Amount <= 0 {
		return PaymentMilestone{}, fmt.Errorf("%w: design fee needs a name and a positive amount", ErrInvalid)
	}
	id, err := s.createOnce(ctx, form, func(tx *Tx) (int64, error) {
		var id int64
		var count int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM payment_milestones WHERE case_id = ? AND kind = ? AND design_agreement_id IS NULL AND extra_revision_no = 0`, caseID, MilestoneDesign).Scan(&count); err != nil {
			return 0, fmt.Errorf("count design fees: %w", err)
		}
		if count >= maxDesignFees {
			return 0, fmt.Errorf("%w: too many design fees", ErrInvalid)
		}
		var err error
		if id, err = insertDesignFee(ctx, tx, caseID, input, 0); err != nil {
			return 0, err
		}
		return id, touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, id)
}

func insertDesignFee(ctx context.Context, tx *Tx, caseID int64, input MilestoneInput, extraRevisionNo int64) (int64, error) {
	var id int64
	err := tx.QueryRowContext(ctx,
		`INSERT INTO payment_milestones (case_id, position, name, amount, kind, extra_revision_no)
		 VALUES (?, (SELECT COALESCE(MAX(position), -1) + 1 FROM payment_milestones WHERE case_id = ? AND kind = ?), ?, ?, ?, ?) RETURNING id`,
		caseID, caseID, MilestoneDesign, input.Name, input.Amount, MilestoneDesign, extraRevisionNo).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("insert design fee: %w", err)
	}
	return id, nil
}
