package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const maxPaymentDueDaysAway = 365

type PaymentDueInput struct {
	DueOn string `json:"dueOn"`
}

func (s *Store) checkPaymentDueOn(dueOn string) error {
	if _, err := time.Parse(time.DateOnly, dueOn); err != nil {
		return fmt.Errorf("%w: payment due date must be YYYY-MM-DD", ErrInvalid)
	}
	if dueOn < s.today() {
		return fmt.Errorf("%w: payment due date is in the past", ErrInvalid)
	}
	if dueOn > s.daysFromToday(maxPaymentDueDaysAway) {
		return fmt.Errorf("%w: payment due date is too far away", ErrInvalid)
	}
	return nil
}

func (s *Store) SetPaymentDue(ctx context.Context, id int64, input PaymentDueInput) (PaymentMilestone, error) {
	if err := s.checkPaymentDueOn(input.DueOn); err != nil {
		return PaymentMilestone{}, err
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		var requestedAt, paidAt sql.NullString
		var agreedDueOn, firstDueOn string
		err := tx.QueryRowContext(ctx,
			`SELECT case_id, requested_at, paid_at, due_on, first_due_on FROM payment_milestones WHERE id = ? FOR UPDATE`, id).
			Scan(&caseID, &requestedAt, &paidAt, &agreedDueOn, &firstDueOn)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		requested := parseTime(requestedAt)
		if requested == nil || paidAt.Valid {
			return fmt.Errorf("%w: only requested unpaid milestones have a due date", ErrWrongState)
		}
		if firstDueOn == "" {
			firstDueOn = domain.PaymentDeadline(*requested, agreedDueOn).Format(time.DateOnly)
		}
		if firstDueOn == input.DueOn {
			firstDueOn = ""
		}
		if _, err := tx.ExecContext(ctx, `UPDATE payment_milestones SET due_on = ?, first_due_on = ? WHERE id = ?`, input.DueOn, firstDueOn, id); err != nil {
			return fmt.Errorf("set payment due date: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, id)
}
