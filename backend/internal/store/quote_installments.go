package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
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
	if len(installments) > 0 && !billing && installments[0].After == domain.BillingTriggerNone && installments[0].RetentionMonths == 0 {
		installments[0].After = domain.BillingTriggerQuoteConfirmed
	}
	return installments, nil
}

func installmentsUnderQuote(ctx context.Context, q scopeQueryer, caseID, quoteID int64, current []domain.QuoteInstallment) ([]domain.QuoteInstallment, error) {
	if len(current) == 0 {
		return current, nil
	}
	revision, version, err := planQuoteRevision(ctx, q, caseID, quoteID)
	if err != nil {
		return nil, err
	}
	planned := make([]domain.QuoteInstallment, len(current), len(current)+1)
	for i, installment := range current {
		if amount, ok := revision.amounts[installment.ID]; ok {
			installment.Amount = amount
		}
		planned[i] = installment
	}
	if revision.newPeriodAmount > 0 {
		planned = append(planned, domain.QuoteInstallment{Name: quoteRevisionPeriodName(version), Amount: revision.newPeriodAmount})
	}
	return planned, nil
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

func quoteInstallmentChanges(ctx context.Context, q scopeQueryer, quote Quote) (*domain.QuoteInstallmentDiff, error) {
	if quote.Status == QuoteSuperseded || quote.Status == QuoteConfirmed {
		return keptInstallmentChanges(ctx, q, quote.ID)
	}
	return installmentChangesSincePrevious(ctx, q, quote.CaseID, quote.ID, quote.Version)
}

func installmentChangesSincePrevious(ctx context.Context, q scopeQueryer, caseID, quoteID, version int64) (*domain.QuoteInstallmentDiff, error) {
	var status QuoteStatus
	var encoded string
	err := q.QueryRowContext(ctx,
		`SELECT status, shown_installments FROM quotes WHERE case_id = ? AND version < ? AND status IN (?, ?, ?) ORDER BY version DESC LIMIT 1`,
		caseID, version, QuoteSent, QuoteConfirmed, QuoteSuperseded).Scan(&status, &encoded)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("find previous installments: %w", err)
	}
	current, err := currentInstallments(ctx, q, caseID)
	if err != nil {
		return nil, err
	}
	before := current
	if status == QuoteSuperseded {
		if before, err = decodeShownInstallments(encoded); err != nil {
			return nil, err
		}
	}
	after, err := installmentsUnderQuote(ctx, q, caseID, quoteID, current)
	if err != nil {
		return nil, err
	}
	return domain.DiffInstallments(before, after), nil
}

func keepInstallmentChanges(ctx context.Context, tx *Tx, quoteID int64) error {
	var caseID, version int64
	if err := tx.QueryRowContext(ctx, `SELECT case_id, version FROM quotes WHERE id = ?`, quoteID).Scan(&caseID, &version); err != nil {
		return fmt.Errorf("find quote version: %w", notFoundIfNoRows(err))
	}
	changes, err := installmentChangesSincePrevious(ctx, tx, caseID, quoteID, version)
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

func keptInstallmentChanges(ctx context.Context, q scopeQueryer, quoteID int64) (*domain.QuoteInstallmentDiff, error) {
	var encoded string
	if err := q.QueryRowContext(ctx, `SELECT installment_changes FROM quotes WHERE id = ?`, quoteID).Scan(&encoded); err != nil {
		return nil, fmt.Errorf("read installment changes: %w", notFoundIfNoRows(err))
	}
	if encoded == "" {
		return nil, nil
	}
	var changes domain.QuoteInstallmentDiff
	if err := json.Unmarshal([]byte(encoded), &changes); err != nil {
		return nil, fmt.Errorf("decode installment changes: %w", err)
	}
	return &changes, nil
}
