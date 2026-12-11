package httpapi

import (
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareMoneyLine struct {
	Name           string               `json:"name"`
	Amount         int64                `json:"amount"`
	Status         domain.PaymentStatus `json:"status"`
	DueOn          string               `json:"dueOn,omitempty"`
	PaidOn         string               `json:"paidOn,omitempty"`
	PaidAmount     int64                `json:"paidAmount,omitempty"`
	ReceiptNo      string               `json:"receiptNo,omitempty"`
	Retention      bool                 `json:"retention,omitempty"`
	RetentionDueOn string               `json:"retentionDueOn,omitempty"`
	RetentionDue   bool                 `json:"retentionDue,omitempty"`
	Token          string               `json:"token,omitempty"`
}

type shareMoneySection struct {
	Lines     []shareMoneyLine `json:"lines"`
	Total     int64            `json:"total"`
	Paid      int64            `json:"paid"`
	Remaining int64            `json:"remaining"`
}

type shareMoney struct {
	ContractReady  bool              `json:"contractReady"`
	Construction   shareMoneySection `json:"construction"`
	RetentionHeld  int64             `json:"retentionHeld"`
	DesignFees     shareMoneySection `json:"designFees"`
	Advances       shareMoneySection `json:"advances"`
	PaidTotal      int64             `json:"paidTotal"`
	RemainingTotal int64             `json:"remainingTotal"`
}

type shareMoneySources struct {
	Totals     domain.Settlement
	Ready      bool
	Payments   []store.PaymentMilestone
	DesignFees []store.PaymentMilestone
	Advances   []store.PaymentMilestone
}

func buildShareMoney(sources shareMoneySources) shareMoney {
	totals := sources.Totals
	construction := shareMoneySection{Lines: moneyLines(sources.Payments), Paid: totals.PaidTotal}
	var retentionHeld int64
	if sources.Ready {
		retentionHeld = domain.HeldRetention(retentionNotYetDue(sources.Payments), totals.Balance)
		construction.Total = totals.ContractTotal
		construction.Remaining = max(totals.Balance-retentionHeld, 0)
	}
	design := shareMoneySection{Lines: moneyLines(sources.DesignFees), Total: totals.DesignFeeTotal, Paid: totals.DesignPaidTotal,
		Remaining: max(totals.DesignBalance, 0)}
	advances := shareMoneySection{Lines: moneyLines(billedAdvances(sources.Advances)), Paid: totals.AdvancePaidTotal}
	for _, line := range advances.Lines {
		advances.Total += line.Amount
	}
	advances.Remaining = max(advances.Total-advances.Paid, 0)
	return shareMoney{
		ContractReady: sources.Ready, Construction: construction, RetentionHeld: retentionHeld, DesignFees: design, Advances: advances,
		PaidTotal:      construction.Paid + design.Paid + advances.Paid,
		RemainingTotal: construction.Remaining + design.Remaining + advances.Remaining,
	}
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
		line := shareMoneyLine{Name: milestone.Name, Amount: milestone.Amount, Status: milestone.Status}
		switch milestone.Status {
		case domain.PaymentPaid:
			line.PaidOn = milestone.PaidAt.In(taipei).Format(time.DateOnly)
			line.PaidAmount = milestone.PaidAmount
			line.ReceiptNo = milestone.ReceiptNo
		case domain.PaymentRequested, domain.PaymentOverdue:
			line.DueOn = paymentDueOn(milestone)
			line.Token = milestone.ShareToken
		default:
			line.Retention = milestone.RetentionMonths > 0
			line.RetentionDueOn = milestone.RetentionDueOn
			line.RetentionDue = milestone.RetentionDue
		}
		lines = append(lines, line)
	}
	return lines
}
