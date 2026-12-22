package httpapi

import (
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareMoneyLine struct {
	Name           string               `json:"name"`
	Label          string               `json:"label,omitempty"`
	Amount         int64                `json:"amount"`
	Status         domain.PaymentStatus `json:"status"`
	DueOn          string               `json:"dueOn,omitempty"`
	DueChangedFrom string               `json:"dueChangedFrom,omitempty"`
	PaidOn         string               `json:"paidOn,omitempty"`
	PaidAmount     int64                `json:"paidAmount,omitempty"`
	WaivedAmount   int64                `json:"waivedAmount,omitempty"`
	ReceiptNo      string               `json:"receiptNo,omitempty"`
	Retention      bool                 `json:"retention,omitempty"`
	RetentionDueOn string               `json:"retentionDueOn,omitempty"`
	RetentionDue   bool                 `json:"retentionDue,omitempty"`
	Token          string               `json:"token,omitempty"`

	TransferReported bool  `json:"transferReported,omitempty"`
	ReportedAmount   int64 `json:"reportedAmount,omitempty"`

	DismissedReport *store.DismissedTransferReport `json:"dismissedReport,omitempty"`

	Expected *shareMoneyExpected `json:"expected,omitempty"`

	ChangeOrders []shareMoneyChange `json:"changeOrders,omitempty"`
}

type shareMoneyChange struct {
	Number int64 `json:"number"`
	Amount int64 `json:"amount"`
}

type shareMoneyExpected struct {
	After domain.BillingTriggerKind `json:"after,omitempty"`
	Trade string                    `json:"trade,omitempty"`
	Soon  bool                      `json:"soon,omitempty"`
	On    string                    `json:"on,omitempty"`
}

type shareMoneySection struct {
	Lines     []shareMoneyLine `json:"lines"`
	Total     int64            `json:"total"`
	Paid      int64            `json:"paid"`
	Remaining int64            `json:"remaining"`
}

type shareMoneyRefund struct {
	RefundedOn   string              `json:"refundedOn"`
	Amount       int64               `json:"amount"`
	Method       store.PaymentMethod `json:"method"`
	AccountLast5 string              `json:"accountLast5"`
}

type shareMoney struct {
	ContractReady  bool               `json:"contractReady"`
	Construction   shareMoneySection  `json:"construction"`
	DesignCredit   int64              `json:"designCredit,omitempty"`
	RetentionHeld  int64              `json:"retentionHeld"`
	DesignFees     shareMoneySection  `json:"designFees"`
	Advances       shareMoneySection  `json:"advances"`
	PaidTotal      int64              `json:"paidTotal"`
	RemainingTotal int64              `json:"remainingTotal"`
	Refunds        []shareMoneyRefund `json:"refunds"`
	RefundedTotal  int64              `json:"refundedTotal"`
}

type shareMoneySources struct {
	Totals     domain.Settlement
	Ready      bool
	Payments   []store.PaymentMilestone
	DesignFees []store.PaymentMilestone
	Advances   []store.PaymentMilestone
	Refunds    []store.ClientRefund
	StartOn    string
	FinishOn   string
	Today      time.Time
}

func buildShareMoney(sources shareMoneySources) shareMoney {
	totals := sources.Totals
	refunds, refunded := clientVisibleRefunds(sources.Refunds)
	construction := shareMoneySection{Lines: moneyLines(sources.Payments), Paid: totals.PaidTotal - refunded}
	addExpectedTiming(construction.Lines, sources)
	var retentionHeld int64
	if sources.Ready {
		balance := domain.DueAfterRefunds(totals.Balance, refunded)
		retentionHeld = domain.HeldRetention(retentionNotYetDue(sources.Payments), balance)
		construction.Total = totals.ContractTotal
		construction.Remaining = max(balance-retentionHeld, 0)
	}
	design := shareMoneySection{Lines: moneyLines(sources.DesignFees), Total: totals.DesignFeeTotal, Paid: totals.DesignPaidTotal,
		Remaining: max(totals.DesignBalance, 0)}
	advances := shareMoneySection{Lines: moneyLines(billedAdvances(sources.Advances)), Paid: totals.AdvancePaidTotal}
	for _, line := range advances.Lines {
		advances.Total += line.Amount
	}
	advances.Remaining = max(advances.Total-advances.Paid-waivedTotal(advances.Lines), 0)
	return shareMoney{
		ContractReady: sources.Ready, Construction: construction, DesignCredit: totals.Quote.Credit, RetentionHeld: retentionHeld, DesignFees: design, Advances: advances,
		PaidTotal:      construction.Paid + design.Paid + advances.Paid,
		RemainingTotal: construction.Remaining + design.Remaining + advances.Remaining,
		Refunds:        refunds, RefundedTotal: refunded,
	}
}

func clientVisibleRefunds(refunds []store.ClientRefund) ([]shareMoneyRefund, int64) {
	visible := make([]shareMoneyRefund, 0, len(refunds))
	var total int64
	for _, refund := range refunds {
		visible = append(visible, shareMoneyRefund{RefundedOn: refund.RefundedOn, Amount: refund.Amount, Method: refund.Method, AccountLast5: refund.AccountLast5})
		total += refund.Amount
	}
	return visible, total
}

func waivedTotal(lines []shareMoneyLine) int64 {
	var waived int64
	for _, line := range lines {
		waived += line.WaivedAmount
	}
	return waived
}

func retentionNotYetDue(milestones []store.PaymentMilestone) int64 {
	var held int64
	for _, milestone := range milestones {
		if retentionWaiting(milestone) {
			held += milestone.Amount
		}
	}
	return held
}

func retentionWaiting(milestone store.PaymentMilestone) bool {
	return milestone.RetentionMonths > 0 && milestone.Status == domain.PaymentPending && !milestone.RetentionDue
}

func billedAdvances(milestones []store.PaymentMilestone) []store.PaymentMilestone {
	billed := []store.PaymentMilestone{}
	for _, milestone := range milestones {
		if milestone.Status != domain.PaymentPending {
			billed = append(billed, milestone)
		}
	}
	return billed
}

func moneyLines(milestones []store.PaymentMilestone) []shareMoneyLine {
	lines := make([]shareMoneyLine, 0, len(milestones))
	for _, milestone := range milestones {
		line := shareMoneyLine{Name: milestone.Name, Label: milestone.Label, Amount: milestone.Amount, Status: milestone.Status, ChangeOrders: changeOrderDeltas(milestone.Adjustments)}
		switch milestone.Status {
		case domain.PaymentPaid:
			line.Token = milestone.ShareToken
			line.PaidOn = milestone.PaidAt.In(taipei).Format(time.DateOnly)
			line.PaidAmount = milestone.PaidAmount
			line.WaivedAmount = milestone.WaivedAmount
			line.ReceiptNo = milestone.ReceiptNo
		case domain.PaymentRequested, domain.PaymentPartial, domain.PaymentOverdue:
			line.DueOn = milestone.DueOn
			line.DueChangedFrom = milestone.DueChangedFrom
			line.Token = milestone.ShareToken
			line.TransferReported = len(milestone.TransferReports) > 0
			line.ReportedAmount = pendingReportedAmount(milestone)
			line.DismissedReport = milestone.DismissedReport
			if milestone.PaidAmount > 0 {
				line.PaidAmount = milestone.PaidAmount
				line.PaidOn = lastPaidOn(milestone)
			}
		default:
			line.Retention = milestone.RetentionMonths > 0
			line.RetentionDueOn = milestone.RetentionDueOn
			line.RetentionDue = milestone.RetentionDue
		}
		lines = append(lines, line)
	}
	return lines
}

func changeOrderDeltas(adjustments []store.PaymentAdjustment) []shareMoneyChange {
	var changes []shareMoneyChange
	for _, adjustment := range adjustments {
		index := slices.IndexFunc(changes, func(change shareMoneyChange) bool { return change.Number == adjustment.ChangeOrderNumber })
		if index < 0 {
			changes = append(changes, shareMoneyChange{Number: adjustment.ChangeOrderNumber})
			index = len(changes) - 1
		}
		changes[index].Amount += adjustment.Amount
	}
	return slices.DeleteFunc(changes, func(change shareMoneyChange) bool { return change.Amount == 0 })
}

func lastPaidOn(milestone store.PaymentMilestone) string {
	if len(milestone.Payments) == 0 {
		return ""
	}
	return milestone.Payments[len(milestone.Payments)-1].PaidOn
}

func addExpectedTiming(lines []shareMoneyLine, sources shareMoneySources) {
	var plan []int
	for i, milestone := range sources.Payments {
		if !domain.RetentionLikeMilestone(milestone.Name, milestone.RetentionMonths) {
			plan = append(plan, i)
		}
	}
	days, scheduled := domain.ScheduleSpread(sources.StartOn, sources.FinishOn, len(plan))
	estimates := map[int]string{}
	today := sources.Today.In(taipei).Format(time.DateOnly)
	for position, i := range plan {
		if scheduled && days[position].Format(time.DateOnly) >= today {
			estimates[i] = days[position].Format(time.DateOnly)
		}
	}
	for i, milestone := range sources.Payments {
		if milestone.Status != domain.PaymentPending || milestone.RetentionMonths > 0 {
			continue
		}
		if trigger := milestone.Trigger; trigger != nil && trigger.Kind != domain.BillingTriggerNone {
			lines[i].Expected = &shareMoneyExpected{After: trigger.Kind, Trade: trigger.Trade, Soon: trigger.Ready}
		} else if on, ok := estimates[i]; ok {
			lines[i].Expected = &shareMoneyExpected{On: on}
		}
	}
}
