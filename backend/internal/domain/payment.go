package domain

import "time"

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
	result := make([]MilestoneAmount, len(templates))
	var allocated int64
	for i, template := range templates {
		amount := roundDiv(total*template.Percent, 100)
		if i == len(templates)-1 {
			amount = total - allocated
		}
		allocated += amount
		result[i] = MilestoneAmount{Name: template.Name, Amount: amount}
	}
	return result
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
