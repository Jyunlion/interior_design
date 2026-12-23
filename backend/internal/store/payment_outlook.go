package store

import (
	"context"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type PaymentOutlookInput struct {
	Hidden bool `json:"hidden"`
}

type PaymentOutlook struct {
	Hidden    bool             `json:"hidden"`
	Estimates map[int64]string `json:"estimates"`
}

func (s *Store) SetPaymentOutlook(ctx context.Context, caseID int64, input PaymentOutlookInput) error {
	return s.inTx(ctx, func(tx *Tx) error {
		err := tx.QueryRowContext(ctx, `UPDATE cases SET payment_outlook_hidden = ? WHERE id = ? RETURNING id`, input.Hidden, caseID).Scan(&caseID)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func (c Case) PaymentOutlook(payments []PaymentMilestone, today string) PaymentOutlook {
	outlook := PaymentOutlook{Hidden: c.PaymentOutlookHidden, Estimates: map[int64]string{}}
	for i, on := range c.BillingEstimates(payments, today) {
		if on != "" {
			outlook.Estimates[payments[i].ID] = on
		}
	}
	return outlook
}

func (c Case) BillingEstimates(payments []PaymentMilestone, today string) []string {
	workOver := c.AcceptedAt != nil || c.ArchivedAt != nil
	estimates := make([]string, len(payments))
	for i, estimate := range billingEstimates(payments, c.StartOn, c.FinishOn) {
		milestone := payments[i]
		switch {
		case milestone.Status != domain.PaymentPending:
		case milestone.RetentionMonths > 0:
			if !milestone.RetentionDue {
				estimates[i] = milestone.RetentionDueOn
			}
		case workOver || estimate.Guessed || estimate.On < today:
		case milestone.Trigger != nil && milestone.Trigger.Ready:
		default:
			estimates[i] = estimate.On
		}
	}
	return estimates
}

func billingEstimates(payments []PaymentMilestone, startOn, finishOn string) []domain.BillingEstimate {
	plan := []domain.PlannedInstallment{}
	positions := []int{}
	for i, milestone := range payments {
		if domain.RetentionLikeMilestone(milestone.Name, milestone.RetentionMonths) {
			continue
		}
		var installment domain.PlannedInstallment
		if trigger := milestone.Trigger; trigger != nil {
			installment = domain.PlannedInstallment{Trigger: trigger.Kind, ScheduledOn: trigger.ExpectedOn}
		}
		plan = append(plan, installment)
		positions = append(positions, i)
	}
	estimates := make([]domain.BillingEstimate, len(payments))
	for position, estimate := range domain.EstimateBillingDays(plan, startOn, finishOn) {
		estimates[positions[position]] = estimate
	}
	return estimates
}
