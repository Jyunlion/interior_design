package domain

import "time"

type PlannedInstallment struct {
	Trigger     BillingTriggerKind
	ScheduledOn string
}

type BillingEstimate struct {
	On      string
	Guessed bool
}

func EstimateBillingDays(plan []PlannedInstallment, startOn, finishOn string) []BillingEstimate {
	estimates := make([]BillingEstimate, len(plan))
	days, scheduled := ScheduleSpread(startOn, finishOn, len(plan))
	acceptanceOn := finishOn
	for _, installment := range plan {
		acceptanceOn = max(acceptanceOn, installment.ScheduledOn)
	}
	for i, installment := range plan {
		switch {
		case installment.ScheduledOn != "":
			estimates[i] = BillingEstimate{On: installment.ScheduledOn}
		case !scheduled:
		case installment.Trigger == BillingTriggerAccepted:
			estimates[i] = BillingEstimate{On: acceptanceOn}
		default:
			estimates[i] = BillingEstimate{On: days[i].Format(time.DateOnly), Guessed: installment.Trigger != BillingTriggerNone}
		}
	}
	return estimates
}
