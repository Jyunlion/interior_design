package store

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

func currentInstallments(ctx context.Context, q queryer, caseID int64) ([]domain.QuoteInstallment, error) {
	installments := []domain.QuoteInstallment{}
	billing := false
	err := eachRow(ctx, q, "current installments",
		`SELECT m.id, m.name, m.amount, COALESCE((SELECT SUM(a.amount) FROM payment_adjustments a WHERE a.milestone_id = m.id), 0),
		   m.retention_months, m.trigger_kind, m.trigger_trade, m.requested_at IS NOT NULL OR m.paid_at IS NOT NULL
		 FROM payment_milestones m WHERE m.case_id = ? AND m.kind = ? ORDER BY m.position, m.id`, []any{caseID, MilestoneConstruction},
		func(row rowScanner) error {
			var installment domain.QuoteInstallment
			err := row.Scan(&installment.ID, &installment.Name, &installment.Amount, &installment.ChangeOrders,
				&installment.RetentionMonths, &installment.After, &installment.Trade, &installment.Billed)
			billing = billing || installment.Billed
			installments = append(installments, installment)
			return err
		})
	if err != nil {
		return nil, err
	}
	installments = domain.WithImpliedAcceptance(installments)
	if len(installments) > 0 && !billing && installments[0].After == domain.BillingTriggerNone && installments[0].RetentionMonths == 0 {
		installments[0].After = domain.BillingTriggerQuoteConfirmed
	}
	return installments, nil
}

func installmentsUnderQuote(ctx context.Context, q scopeQueryer, caseID, quoteID int64, current []domain.QuoteInstallment) ([]domain.QuoteInstallment, error) {
	if len(current) == 0 {
		return current, nil
	}
	plan, err := readQuoteRevisionPlan(ctx, q, caseID, quoteID)
	return plan.applyTo(current), err
}

type quoteRevisionPlan struct {
	revision milestoneRevision
	version  int64
}

func readQuoteRevisionPlan(ctx context.Context, q scopeQueryer, caseID, quoteID int64) (plan quoteRevisionPlan, err error) {
	plan.revision, plan.version, err = planQuoteRevision(ctx, q, caseID, quoteID)
	return plan, err
}

func (plan quoteRevisionPlan) applyTo(current []domain.QuoteInstallment) []domain.QuoteInstallment {
	if len(current) == 0 {
		return current
	}
	planned := make([]domain.QuoteInstallment, len(current), len(current)+1)
	for i, installment := range current {
		if amount, ok := plan.revision.amounts[installment.ID]; ok {
			installment.Amount = amount
		}
		planned[i] = installment
	}
	if plan.revision.newPeriodAmount > 0 {
		planned = append(planned, domain.QuoteInstallment{Name: quoteRevisionPeriodName(plan.version), Amount: plan.revision.newPeriodAmount})
	}
	return planned
}

func installmentsShownOn(ctx context.Context, q scopeQueryer, caseID, quoteID int64) (string, error) {
	current, err := currentInstallments(ctx, q, caseID)
	if err != nil {
		return "", err
	}
	shown, err := installmentsUnderQuote(ctx, q, caseID, quoteID, current)
	if err != nil {
		return "", err
	}
	encoded, err := json.Marshal(shown)
	if err != nil {
		return "", fmt.Errorf("encode shown installments: %w", err)
	}
	return string(encoded), nil
}

func decodeShownInstallments(encoded string) ([]domain.QuoteInstallment, error) {
	if encoded == "" {
		return nil, nil
	}
	var shown []domain.QuoteInstallment
	if err := json.Unmarshal([]byte(encoded), &shown); err != nil {
		return nil, fmt.Errorf("decode shown installments: %w", err)
	}
	return shown, nil
}

func (s *Store) shownInstallments(ctx context.Context, quote Quote) ([]PaymentMilestone, error) {
	var encoded string
	if err := s.db.QueryRowContext(ctx, `SELECT shown_installments FROM quotes WHERE id = ?`, quote.ID).Scan(&encoded); err != nil {
		return nil, fmt.Errorf("read shown installments: %w", notFoundIfNoRows(err))
	}
	shown, err := decodeShownInstallments(encoded)
	if err != nil {
		return nil, err
	}
	payments := make([]PaymentMilestone, len(shown))
	for i, installment := range shown {
		payments[i] = PaymentMilestone{ID: installment.ID, CaseID: quote.CaseID, Kind: MilestoneConstruction, Name: installment.Name, Amount: installment.Amount,
			RetentionMonths: installment.RetentionMonths, Status: domain.PaymentPending, Trigger: &MilestoneTrigger{Kind: installment.After, Trade: installment.Trade}}
	}
	return payments, nil
}

type installmentHistory struct {
	quoteID, caseID int64
	status          QuoteStatus
	kept            string
	previousStatus  QuoteStatus
	previousShown   string
}

type quoteInstallmentParts struct {
	current []domain.QuoteInstallment
	plan    quoteRevisionPlan
}

func readInstallmentHistory(ctx context.Context, q scopeQueryer, quoteID int64) (installmentHistory, error) {
	history := installmentHistory{quoteID: quoteID}
	err := q.QueryRowContext(ctx,
		`SELECT n.case_id, n.status, n.installment_changes, COALESCE(p.status, ''), COALESCE(p.shown_installments, '')
		 FROM quotes n LEFT JOIN LATERAL (
		   SELECT status, shown_installments FROM quotes WHERE case_id = n.case_id AND version < n.version AND status IN (?, ?, ?) ORDER BY version DESC LIMIT 1
		 ) p ON TRUE WHERE n.id = ?`,
		QuoteSent, QuoteConfirmed, QuoteSuperseded, quoteID).
		Scan(&history.caseID, &history.status, &history.kept, &history.previousStatus, &history.previousShown)
	if err != nil {
		return history, fmt.Errorf("read installment history: %w", notFoundIfNoRows(err))
	}
	return history, nil
}

func (h installmentHistory) isSettled() bool {
	return h.status == QuoteSuperseded || h.status == QuoteConfirmed
}

func installmentPartReads(q scopeQueryer, history installmentHistory, parts *quoteInstallmentParts) []func(context.Context) error {
	if history.previousStatus == "" {
		return nil
	}
	return []func(context.Context) error{
		readInto(&parts.current, func(ctx context.Context) ([]domain.QuoteInstallment, error) {
			return currentInstallments(ctx, q, history.caseID)
		}),
		readInto(&parts.plan, func(ctx context.Context) (quoteRevisionPlan, error) {
			return readQuoteRevisionPlan(ctx, q, history.caseID, history.quoteID)
		}),
	}
}

func (h installmentHistory) readsWhileOpen(q scopeQueryer, parts *quoteInstallmentParts) []func(context.Context) error {
	if h.isSettled() {
		return nil
	}
	return installmentPartReads(q, h, parts)
}

func (h installmentHistory) changes(parts quoteInstallmentParts) (*domain.QuoteInstallmentDiff, error) {
	if h.isSettled() {
		return decodeInstallmentChanges(h.kept)
	}
	return h.sincePrevious(parts)
}

func (h installmentHistory) sincePrevious(parts quoteInstallmentParts) (*domain.QuoteInstallmentDiff, error) {
	if h.previousStatus == "" {
		return nil, nil
	}
	before := parts.current
	if h.previousStatus == QuoteSuperseded {
		var err error
		if before, err = decodeShownInstallments(h.previousShown); err != nil {
			return nil, err
		}
		before = domain.WithImpliedAcceptance(before)
	}
	return domain.DiffInstallments(before, parts.plan.applyTo(parts.current)), nil
}

func (s *Store) QuoteInstallmentChanges(ctx context.Context, quoteID int64) (*domain.QuoteInstallmentDiff, error) {
	history, err := readInstallmentHistory(ctx, s.db, quoteID)
	if err != nil {
		return nil, err
	}
	var parts quoteInstallmentParts
	if err := s.togetherUnlessBesideOthers(ctx, history.readsWhileOpen(s.db, &parts)...); err != nil {
		return nil, err
	}
	return history.changes(parts)
}

func keepInstallmentChanges(ctx context.Context, tx *Tx, quoteID int64) error {
	history, err := readInstallmentHistory(ctx, tx, quoteID)
	if err != nil {
		return err
	}
	var parts quoteInstallmentParts
	if err := oneByOne(ctx, installmentPartReads(tx, history, &parts)); err != nil {
		return err
	}
	changes, err := history.sincePrevious(parts)
	if err != nil || changes == nil {
		return err
	}
	encoded, err := json.Marshal(changes)
	if err != nil {
		return fmt.Errorf("encode installment changes: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE quotes SET installment_changes = ? WHERE id = ?`, string(encoded), quoteID); err != nil {
		return fmt.Errorf("keep installment changes: %w", err)
	}
	return nil
}

func decodeInstallmentChanges(encoded string) (*domain.QuoteInstallmentDiff, error) {
	if encoded == "" {
		return nil, nil
	}
	var changes domain.QuoteInstallmentDiff
	if err := json.Unmarshal([]byte(encoded), &changes); err != nil {
		return nil, fmt.Errorf("decode installment changes: %w", err)
	}
	return &changes, nil
}
