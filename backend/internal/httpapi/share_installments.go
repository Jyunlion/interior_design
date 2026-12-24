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

	DesignCredit int64  `json:"designCredit,omitempty"`
	QuoteGap     string `json:"quoteGap,omitempty"`
}

type shareOtherDue struct {
	Lines []shareOtherDueLine `json:"lines"`
	Total int64               `json:"total"`
}

type shareOtherDueLine struct {
	Name   string `json:"name"`
	Amount int64  `json:"amount"`
	DueOn  string `json:"dueOn"`

	ReportableID int64 `json:"reportableId,omitempty"`
}

type shareMoneyReads struct {
	totals   domain.Settlement
	ready    bool
	refunds  []store.ClientRefund
	triggers store.MilestoneTriggers
}

func (a *api) shareMoneyReads(caseID int64, money *shareMoneyReads) []viewRead {
	return []viewRead{
		func(ctx context.Context) (err error) {
			money.totals, money.ready, money.refunds, err = a.store.PaymentTotals(ctx, caseID)
			return err
		},
		readByID(&money.triggers, caseID, a.store.CaseMilestoneTriggers),
	}
}

func (a *api) caseShareMoney(c store.Case, reads shareMoneyReads, payments, designFees, advances []store.PaymentMilestone) shareMoney {
	return buildShareMoney(shareMoneySources{Totals: reads.totals, Ready: reads.ready, Payments: reads.triggers.AttachTo(slices.Clone(payments)),
		DesignFees: reads.triggers.AttachTo(slices.Clone(designFees)), Advances: advances, Refunds: reads.refunds, Case: c, Today: a.store.Now()})
}

func (a *api) attachQuote(ctx context.Context, view *shareView, c store.Case, link store.ShareLink) error {
	var quote store.Quote
	var payments []store.PaymentMilestone
	var money shareMoneyReads
	var questions []store.ClientRequest
	var installmentChanges *domain.QuoteInstallmentDiff
	var book store.QuoteBook
	reads := append([]viewRead{
		readInto(&book, func(ctx context.Context) (store.QuoteBook, error) {
			return a.store.QuoteBook(ctx, c.ID, link.TargetID)
		}),
		readByID(&payments, c.ID, a.store.ListPayments),
		readByID(&quote, link.TargetID, a.store.QuoteWithoutInstallmentChanges),
		readByID(&installmentChanges, link.TargetID, a.store.QuoteInstallmentChanges),
		readInto(&questions, func(ctx context.Context) ([]store.ClientRequest, error) {
			return a.store.ListDocumentQuestions(ctx, c.ID, documentSource(link))
		}),
	}, a.shareMoneyReads(c.ID, &money)...)
	if err := a.store.Together(ctx, reads...); err != nil {
		return err
	}
	view.SeparateDesignFee = separateDesignFee(quote.SignedDesignFee)
	view.QuoteRevision = quoteRevision(quote)
	askable := quoteTakesQuestions(quote)
	quote = quote.WithInstallmentChanges(installmentChanges).ForClient()
	view.Quote, view.QuoteBook = &quote, &book
	view.Case.AcceptedAt = c.AcceptedAt
	view.Questions = shareQuestionsFor(c, questions, askable)
	planned := payments
	if err := a.store.Together(ctx,
		readInto(&view.PriorEstimate, func(ctx context.Context) (*sharePriorEstimate, error) { return a.priorEstimate(ctx, quote) }),
		readInto(&planned, func(ctx context.Context) ([]store.PaymentMilestone, error) {
			return a.store.PaymentsUnderQuote(ctx, quote, payments)
		}),
	); err != nil {
		return err
	}
	if quote.Status == store.QuoteDraft {
		return nil
	}
	view.Installments = a.quoteInstallments(c, quote, planned, money)
	return nil
}

type shareQuoteRevision struct {
	LatestVersion int64  `json:"latestVersion,omitempty"`
	LatestSigned  bool   `json:"latestSigned,omitempty"`
	LatestToken   string `json:"latestToken,omitempty"`
}

func quoteRevision(quote store.Quote) *shareQuoteRevision {
	if quote.Status != store.QuoteSuperseded {
		return nil
	}
	if !quote.Newer.ReachedClient() {
		return &shareQuoteRevision{}
	}
	return &shareQuoteRevision{LatestVersion: quote.Newer.Version, LatestSigned: quote.Newer.Status == store.QuoteConfirmed, LatestToken: quote.Newer.ShareToken}
}

func quoteTakesQuestions(quote store.Quote) bool {
	return quote.Status == store.QuoteSent || (quote.Status == store.QuoteSuperseded && !quote.Newer.ReachedClient())
}

func (a *api) quoteInstallments(c store.Case, quote store.Quote, payments []store.PaymentMilestone, reads shareMoneyReads) *shareInstallments {
	if len(payments) == 0 {
		return nil
	}
	money := a.caseShareMoney(c, reads, payments, nil, nil)
	gap := installmentsBesideQuote(quote, payments, reads.totals)
	if quote.Status != store.QuoteConfirmed {
		return &shareInstallments{Planned: true, Lines: plannedLines(money.Construction.Lines), QuoteGap: gap}
	}
	return &shareInstallments{Lines: withoutLineTokens(money.Construction.Lines), Paid: money.Construction.Paid, After: constructionStillDue(money), QuoteGap: gap}
}

func installmentsBesideQuote(quote store.Quote, payments []store.PaymentMilestone, totals domain.Settlement) string {
	planned := domain.QuotedInstallments{Version: quote.Version, QuoteTotal: quote.Total, Tax: quote.Tax, DesignCredit: quote.DesignCredit,
		SignedChanges: totals.AddedTotal + totals.DeductedTotal, Amounts: store.PaymentAmounts(payments)}
	if signed := totals.Quote; quote.Status == store.QuoteConfirmed {
		planned.Version, planned.QuoteTotal, planned.Tax, planned.DesignCredit = signed.Version, signed.Total, signed.Tax, signed.Credit
	}
	return planned.Reconcile().TextBeside(quote.Version, quote.Total)
}

func (a *api) attachPayment(ctx context.Context, view *shareView, c store.Case, paymentID int64) error {
	var payment store.PaymentMilestone
	var milestones store.CaseMilestones
	var money shareMoneyReads
	reads := append([]viewRead{
		readByID(&milestones, c.ID, a.store.ListCaseMilestones),
		readByID(&payment, paymentID, a.store.GetPayment),
	}, a.shareMoneyReads(c.ID, &money)...)
	if err := a.store.Together(ctx, reads...); err != nil {
		return err
	}
	payment = payment.WithoutReminder()
	view.Payment = &payment
	view.OtherDue = otherDueBeside(payment, milestones)
	view.Installments = a.paymentInstallments(c, payment, milestones, money)
	return nil
}

func otherDueBeside(payment store.PaymentMilestone, milestones store.CaseMilestones) *shareOtherDue {
	var others []shareOtherDueLine
	total := stillDueAfterReports(payment)
	for _, milestone := range slices.Concat(milestones.Payments, milestones.DesignFees, milestones.Advances) {
		if milestone.ID == payment.ID {
			continue
		}
		if amount := stillDueAfterReports(milestone); amount > 0 {
			line := shareOtherDueLine{Name: milestone.Label, Amount: amount, DueOn: milestone.DueOn}
			if len(milestone.TransferReports) < store.MaxPendingTransferReports {
				line.ReportableID = milestone.ID
			}
			others = append(others, line)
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

func (a *api) paymentInstallments(c store.Case, payment store.PaymentMilestone, milestones store.CaseMilestones, reads shareMoneyReads) *shareInstallments {
	var money shareMoney
	switch payment.Kind {
	case store.MilestoneConstruction:
		money = a.caseShareMoney(c, reads, milestones.Payments, nil, nil)
	case store.MilestoneDesign:
		money = a.caseShareMoney(c, reads, nil, milestones.DesignFees, nil)
	default:
		return nil
	}
	section, stillDue, siblings, credit := money.DesignFees, money.DesignFees.Remaining, milestones.DesignFees, int64(0)
	if payment.Kind == store.MilestoneConstruction {
		section, stillDue, siblings, credit = money.Construction, constructionStillDue(money), milestones.Payments, money.DesignCredit
	}
	current := slices.IndexFunc(siblings, func(milestone store.PaymentMilestone) bool { return milestone.ID == payment.ID })
	if current < 0 {
		return nil
	}
	return &shareInstallments{Lines: withoutLineTokens(section.Lines), Current: &current, Paid: section.Paid, ThisTime: lineOutstanding(section.Lines[current]),
		After: max(stillDue-requestedOutstanding(section.Lines), 0), DesignCredit: credit}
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
