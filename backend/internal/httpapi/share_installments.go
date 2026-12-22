package httpapi

import (
	"context"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareInstallments struct {
	Planned  bool             `json:"planned"`
	Lines    []shareMoneyLine `json:"lines"`
	Current  *int             `json:"current,omitempty"`
	Paid     int64            `json:"paid"`
	ThisTime int64            `json:"thisTime"`
	After    int64            `json:"after"`

	DesignCredit int64 `json:"designCredit,omitempty"`
}

type shareOtherDue struct {
	Lines []shareOtherDueLine `json:"lines"`
	Total int64               `json:"total"`
}

type shareOtherDueLine struct {
	Name   string `json:"name"`
	Amount int64  `json:"amount"`
	DueOn  string `json:"dueOn"`
}

func (a *api) caseShareMoney(ctx context.Context, c store.Case, payments, designFees, advances []store.PaymentMilestone) (shareMoney, error) {
	totals, ready, refunds, err := a.store.PaymentTotals(ctx, c.ID)
	if err != nil {
		return shareMoney{}, err
	}
	triggered, err := a.store.WithMilestoneTriggers(ctx, c.ID, slices.Clone(payments))
	if err != nil {
		return shareMoney{}, err
	}
	return buildShareMoney(shareMoneySources{Totals: totals, Ready: ready, Payments: triggered, DesignFees: designFees, Advances: advances, Refunds: refunds,
		StartOn: c.StartOn, FinishOn: c.FinishOn, Today: a.store.Now()}), nil
}

func (a *api) quoteInstallments(ctx context.Context, c store.Case, quote store.Quote) (*shareInstallments, error) {
	if quote.Status == store.QuoteDraft {
		return nil, nil
	}
	payments, err := a.store.ListPaymentsForQuote(ctx, quote)
	if err != nil || len(payments) == 0 {
		return nil, err
	}
	money, err := a.caseShareMoney(ctx, c, payments, nil, nil)
	if err != nil {
		return nil, err
	}
	if quote.Status != store.QuoteConfirmed {
		return &shareInstallments{Planned: true, Lines: plannedLines(money.Construction.Lines)}, nil
	}
	return &shareInstallments{Lines: withoutLineTokens(money.Construction.Lines), Paid: money.Construction.Paid, After: constructionStillDue(money)}, nil
}

func (a *api) attachPaymentBreakdown(ctx context.Context, view *shareView, c store.Case, payment store.PaymentMilestone) error {
	milestones, err := a.store.ListCaseMilestones(ctx, c.ID)
	if err != nil {
		return err
	}
	view.OtherDue = otherDueBeside(payment, milestones)
	view.Installments, err = a.paymentInstallments(ctx, c, payment, milestones)
	return err
}

func otherDueBeside(payment store.PaymentMilestone, milestones store.CaseMilestones) *shareOtherDue {
	var others []shareOtherDueLine
	total := stillDueAfterReports(payment)
	for _, milestone := range slices.Concat(milestones.Payments, milestones.DesignFees, milestones.Advances) {
		if milestone.ID == payment.ID {
			continue
		}
		if amount := stillDueAfterReports(milestone); amount > 0 {
			others = append(others, shareOtherDueLine{Name: milestone.Label, Amount: amount, DueOn: milestone.DueOn})
			total += amount
		}
	}
	if len(others) == 0 {
		return nil
	}
	slices.SortStableFunc(others, func(a, b shareOtherDueLine) int { return strings.Compare(a.DueOn, b.DueOn) })
	return &shareOtherDue{Lines: others, Total: total}
}

func stillDueAfterReports(milestone store.PaymentMilestone) int64 {
	if milestone.RequestedAt == nil || milestone.Status == domain.PaymentPaid {
		return 0
	}
	return max(milestone.Amount-milestone.PaidAmount-pendingReportedAmount(milestone), 0)
}

func (a *api) paymentInstallments(ctx context.Context, c store.Case, payment store.PaymentMilestone, milestones store.CaseMilestones) (*shareInstallments, error) {
	var money shareMoney
	var err error
	switch payment.Kind {
	case store.MilestoneConstruction:
		money, err = a.caseShareMoney(ctx, c, milestones.Payments, nil, nil)
	case store.MilestoneDesign:
		money, err = a.caseShareMoney(ctx, c, nil, milestones.DesignFees, nil)
	default:
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	section, stillDue, siblings, credit := money.DesignFees, money.DesignFees.Remaining, milestones.DesignFees, int64(0)
	if payment.Kind == store.MilestoneConstruction {
		section, stillDue, siblings, credit = money.Construction, constructionStillDue(money), milestones.Payments, money.DesignCredit
	}
	current := slices.IndexFunc(siblings, func(milestone store.PaymentMilestone) bool { return milestone.ID == payment.ID })
	if current < 0 {
		return nil, nil
	}
	return &shareInstallments{Lines: withoutLineTokens(section.Lines), Current: &current, Paid: section.Paid, ThisTime: lineOutstanding(section.Lines[current]),
		After: max(stillDue-requestedOutstanding(section.Lines), 0), DesignCredit: credit}, nil
}

func requestedOutstanding(lines []shareMoneyLine) int64 {
	var requested int64
	for _, line := range lines {
		if line.Status != domain.PaymentPending {
			requested += lineOutstanding(line)
		}
	}
	return requested
}

func constructionStillDue(money shareMoney) int64 {
	if money.ContractReady {
		return money.Construction.Remaining + money.RetentionHeld
	}
	var due int64
	for _, line := range money.Construction.Lines {
		due += lineOutstanding(line)
	}
	return due
}

func lineOutstanding(line shareMoneyLine) int64 {
	if line.Status == domain.PaymentPaid {
		return 0
	}
	return max(line.Amount-line.PaidAmount, 0)
}

func withoutLineTokens(lines []shareMoneyLine) []shareMoneyLine {
	stripped := slices.Clone(lines)
	for i := range stripped {
		stripped[i].Token = ""
	}
	return stripped
}

func plannedLines(lines []shareMoneyLine) []shareMoneyLine {
	planned := make([]shareMoneyLine, len(lines))
	for i, line := range lines {
		planned[i] = shareMoneyLine{Name: line.Name, Amount: line.Amount, Status: domain.PaymentPending, Retention: line.Retention, Expected: line.Expected}
	}
	return planned
}
