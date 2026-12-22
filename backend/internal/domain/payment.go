package domain

import (
	"slices"
	"time"
)

type MilestoneTemplate struct {
	Name    string
	Percent int64
}

var DefaultMilestones = []MilestoneTemplate{
	{Name: "開工前", Percent: 20},
	{Name: "完成 1/3", Percent: 20},
	{Name: "完成 2/3", Percent: 20},
	{Name: "完工", Percent: 20},
	{Name: "驗收點交", Percent: 15},
	{Name: "保固金", Percent: 5},
}

type MilestoneAmount struct {
	Name   string
	Amount int64
}

func SplitByTemplate(total int64, templates []MilestoneTemplate) []MilestoneAmount {
	shares := make([]int64, len(templates))
	for i, template := range templates {
		shares[i] = template.Percent * MilliPercent
	}
	result := make([]MilestoneAmount, len(templates))
	for i, amount := range SplitByShares(total, shares) {
		result[i] = MilestoneAmount{Name: templates[i].Name, Amount: amount}
	}
	return result
}

const (
	MilliPercent      = 1000
	WholeMilliPercent = 100 * MilliPercent
)

func SplitByShares(total int64, milliPercents []int64) []int64 {
	amounts := make([]int64, len(milliPercents))
	var allocated int64
	for i, share := range milliPercents {
		amounts[i] = min(roundDiv(total*share, WholeMilliPercent), total-allocated)
		if i == len(milliPercents)-1 {
			amounts[i] = total - allocated
		}
		allocated += amounts[i]
	}
	return amounts
}

func IsPercentSplit(amounts, milliPercents []int64) bool {
	var total, shares int64
	for i, amount := range amounts {
		total += amount
		shares += milliPercents[i]
	}
	return shares == WholeMilliPercent && slices.Equal(amounts, SplitByShares(total, milliPercents))
}

type PaymentStatus string

const (
	PaymentPending   PaymentStatus = "pending"
	PaymentRequested PaymentStatus = "requested"
	PaymentPartial   PaymentStatus = "partial"
	PaymentOverdue   PaymentStatus = "overdue"
	PaymentPaid      PaymentStatus = "paid"
)

func StatusOfMilestone(requestedAt, paidAt *time.Time, paidAmount int64, agreedDueOn string, now time.Time) PaymentStatus {
	status := StatusOfPayment(requestedAt, paidAt, agreedDueOn, now)
	if status == PaymentRequested && paidAmount > 0 {
		return PaymentPartial
	}
	return status
}

func StatusOfPayment(requestedAt, paidAt *time.Time, agreedDueOn string, now time.Time) PaymentStatus {
	switch {
	case paidAt != nil:
		return PaymentPaid
	case requestedAt == nil:
		return PaymentPending
	case PaymentIsOverdue(PaymentDeadline(*requestedAt, agreedDueOn), now):
		return PaymentOverdue
	default:
		return PaymentRequested
	}
}

func PaymentDueOn(requestedAt time.Time) time.Time {
	return calendarDay(requestedAt.In(Taipei)).AddDate(0, 0, PaymentDueDays)
}

func PaymentDeadline(requestedAt time.Time, agreedDueOn string) time.Time {
	if agreed, err := time.Parse(time.DateOnly, agreedDueOn); err == nil {
		return agreed
	}
	return PaymentDueOn(requestedAt)
}

func PaymentDaysOverdue(dueOn, now time.Time) int {
	days := int(calendarDay(now.In(Taipei)).Sub(dueOn).Hours() / 24)
	return max(days, 0)
}

func PaymentIsOverdue(dueOn, now time.Time) bool {
	return PaymentDaysOverdue(dueOn, now) > 0
}

func PaymentOverdueRequestedBefore(now time.Time) time.Time {
	today := now.In(Taipei)
	return time.Date(today.Year(), today.Month(), today.Day()-PaymentDueDays, 0, 0, 0, 0, Taipei)
}
