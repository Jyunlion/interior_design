package store

import (
	"context"
	"errors"
	"fmt"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const signedDesignTotal = `(SELECT a.total FROM design_agreements a WHERE a.case_id = ? AND a.confirmed_at IS NOT NULL ORDER BY a.version DESC LIMIT 1)`

type billedDesignFee struct {
	id     int64
	name   string
	paid   int64
	waived int64
	domain.BilledFee
}

func lockDesignFeesBeside(ctx context.Context, tx *Tx, milestoneID int64) error {
	_, err := tx.ExecContext(ctx,
		`SELECT id FROM payment_milestones WHERE kind = ? AND case_id = (SELECT case_id FROM payment_milestones WHERE id = ? AND kind = ?) ORDER BY id FOR UPDATE`,
		MilestoneDesign, milestoneID, MilestoneDesign)
	if err != nil {
		return fmt.Errorf("lock design fees: %w", err)
	}
	return nil
}

func creditOverpaidDesignFees(ctx context.Context, tx *Tx, caseID int64) error {
	_, err := tx.ExecContext(ctx,
		`UPDATE payment_milestones SET amount = paid_amount WHERE case_id = ? AND design_agreement_id IS NOT NULL AND paid_amount > amount`, caseID)
	if err != nil {
		return fmt.Errorf("credit overpaid design fees: %w", err)
	}
	return nil
}

func billedDesignFees(ctx context.Context, tx *Tx, caseID int64) ([]billedDesignFee, error) {
	fees := []billedDesignFee{}
	err := eachRow(ctx, tx, "billed design fees",
		`SELECT m.id, m.name, m.paid_amount, m.waived_amount, m.amount,
		   m.paid_amount + COALESCE((SELECT SUM(r.amount) FROM payment_transfer_reports r WHERE r.milestone_id = m.id AND r.resolution = ''), 0)
		 FROM payment_milestones m WHERE m.case_id = ? AND m.design_agreement_id IS NOT NULL ORDER BY m.position, m.id`, []any{caseID},
		func(row rowScanner) error {
			var fee billedDesignFee
			err := row.Scan(&fee.id, &fee.name, &fee.paid, &fee.waived, &fee.Amount, &fee.Committed)
			fees = append(fees, fee)
			return err
		})
	return fees, err
}

func trimDesignFees(ctx context.Context, tx *Tx, caseID, total int64, now string, keepID int64) error {
	fees, err := billedDesignFees(ctx, tx, caseID)
	if err != nil {
		return err
	}
	plan := make([]domain.BilledFee, len(fees))
	for i, fee := range fees {
		plan[i] = fee.BilledFee
	}
	amounts := domain.TrimBilledFees(plan, total)
	var survivorID int64
	for i, fee := range fees {
		if amounts[i] > 0 {
			survivorID = fee.id
		}
	}
	for i, fee := range fees {
		switch {
		case amounts[i] == fee.Amount:
		case amounts[i] > 0:
			err = shrinkDesignFee(ctx, tx, fee, amounts[i])
		case fee.id != keepID:
			err = dropDesignFee(ctx, tx, fee, survivorID, now)
		}
		if err != nil {
			return err
		}
	}
	return nil
}

func shrinkDesignFee(ctx context.Context, tx *Tx, fee billedDesignFee, amount int64) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE payment_milestones SET amount = ?, waived_amount = CASE WHEN waived_amount > 0 THEN ? - paid_amount ELSE 0 END WHERE id = ?`, amount, amount, fee.id); err != nil {
		return fmt.Errorf("shrink design fee: %w", err)
	}
	if fee.waived > 0 || fee.paid < amount {
		return nil
	}
	return recomputeMilestonePaid(ctx, tx, fee.id, amount, fee.paid)
}

func dropDesignFee(ctx context.Context, tx *Tx, fee billedDesignFee, survivorID int64, now string) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE deleted_milestone_payments SET milestone_id = ?, reason = '（原「' || CAST(? AS TEXT) || '」）' || reason WHERE milestone_id = ?`, survivorID, fee.name, fee.id); err != nil {
		return fmt.Errorf("keep deleted payments of a dropped design fee: %w", err)
	}
	if err := withdrawShareLinks(ctx, tx, SharePayment, fee.id, now); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM payment_milestones WHERE id = ?`, fee.id); err != nil {
		return fmt.Errorf("drop design fee: %w", err)
	}
	return nil
}

func trimToSignedAgreement(ctx context.Context, tx *Tx, milestoneID, caseID int64, now string, keepID int64) error {
	var agreed bool
	var total int64
	err := tx.QueryRowContext(ctx,
		`SELECT design_agreement_id IS NOT NULL, COALESCE(`+signedDesignTotal+`, 0) FROM payment_milestones WHERE id = ?`, caseID, milestoneID).Scan(&agreed, &total)
	if err != nil {
		return fmt.Errorf("signed design total: %w", err)
	}
	if !agreed || total == 0 {
		return nil
	}
	return trimDesignFees(ctx, tx, caseID, total, now, keepID)
}

func (s *Store) paymentAfterTrim(ctx context.Context, id int64) (PaymentMilestone, error) {
	milestone, err := s.GetPayment(ctx, id)
	if errors.Is(err, ErrNotFound) {
		return PaymentMilestone{ID: id, Kind: MilestoneDesign, Status: domain.PaymentPending, Payments: []MilestonePayment{}, TransferReports: []TransferReport{}, Adjustments: []PaymentAdjustment{}}, nil
	}
	return milestone, err
}
