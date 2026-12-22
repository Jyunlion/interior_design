package store

import (
	"context"
	"fmt"
)

func (s *Store) RecordPaymentReminder(ctx context.Context, id int64) (PaymentMilestone, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		_, requested, paid, err := paymentState(ctx, tx, id)
		if err != nil {
			return err
		}
		if paid || !requested {
			return fmt.Errorf("%w: only requested unpaid milestones can be reminded", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE payment_milestones SET last_reminded_at = ?, remind_count = remind_count + 1 WHERE id = ?`, s.timestamp(), id); err != nil {
			return fmt.Errorf("record payment reminder: %w", err)
		}
		return nil
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, id)
}

func (m PaymentMilestone) WithoutReminder() PaymentMilestone {
	m.LastRemindedAt = nil
	m.RemindCount = 0
	m.AgreementID = 0
	if len(m.Payments) > 0 {
		payments := make([]MilestonePayment, len(m.Payments))
		for i, payment := range m.Payments {
			payment.InvoiceNotNeeded = false
			payments[i] = payment
		}
		m.Payments = payments
	}
	return m
}

func WithoutReminders(milestones []PaymentMilestone) []PaymentMilestone {
	cleaned := make([]PaymentMilestone, len(milestones))
	for i, milestone := range milestones {
		cleaned[i] = milestone.WithoutReminder()
	}
	return cleaned
}
