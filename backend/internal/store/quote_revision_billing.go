package store

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type milestoneRevision struct {
	amounts         map[int64]int64
	newPeriodAmount int64
}

func (r milestoneRevision) isEmpty() bool {
	return len(r.amounts) == 0 && r.newPeriodAmount == 0
}

func quoteRevisionPeriodName(version int64) string {
	return fmt.Sprintf("報價第 %d 版追加", version)
}

func reviseMilestones(milestones []numberedMilestone, oldContract, newContract int64) milestoneRevision {
	var planned, openTotal int64
	var open []numberedMilestone
	for _, milestone := range milestones {
		planned += milestone.amount
		if milestone.open && milestone.amount > 0 {
			open = append(open, milestone)
			openTotal += milestone.amount
		}
	}
	delta := newContract - oldContract
	if len(milestones) == 0 || delta == 0 || planned != oldContract {
		return milestoneRevision{}
	}
	if len(open) == 0 {
		return milestoneRevision{newPeriodAmount: max(delta, 0)}
	}
	amounts := make([]int64, len(open))
	for i, milestone := range open {
		amounts[i] = milestone.amount
	}
	revision := milestoneRevision{amounts: make(map[int64]int64, len(open))}
	for i, amount := range scaleAmounts(amounts, openTotal, max(openTotal+delta, 0)) {
		revision.amounts[open[i].id] = amount
	}
	return revision
}

func planQuoteRevision(ctx context.Context, q scopeQueryer, caseID, quoteID int64) (milestoneRevision, int64, error) {
	var version, newQuoteTotal, approvedChanges int64
	var previousTotal sql.NullInt64
	err := q.QueryRowContext(ctx,
		`SELECT n.version, n.total,
		   (SELECT total FROM quotes p WHERE p.case_id = n.case_id AND p.status = ? ORDER BY p.version DESC LIMIT 1),
		   COALESCE((SELECT SUM(total) FROM change_orders o WHERE o.case_id = n.case_id AND o.status = ?), 0)
		 FROM quotes n WHERE n.id = ?`,
		QuoteConfirmed, ChangeOrderApproved, quoteID).Scan(&version, &newQuoteTotal, &previousTotal, &approvedChanges)
	if err != nil {
		return milestoneRevision{}, 0, fmt.Errorf("load quote revision: %w", notFoundIfNoRows(err))
	}
	if !previousTotal.Valid {
		return milestoneRevision{}, version, nil
	}
	milestones, err := numberedMilestones(ctx, q, caseID)
	if err != nil {
		return milestoneRevision{}, 0, err
	}
	return reviseMilestones(milestones, previousTotal.Int64+approvedChanges, newQuoteTotal+approvedChanges), version, nil
}

func applyQuoteRevisionToPayments(ctx context.Context, tx *Tx, caseID, quoteID int64) error {
	revision, version, err := planQuoteRevision(ctx, tx, caseID, quoteID)
	if err != nil {
		return err
	}
	for id, amount := range revision.amounts {
		if _, err := tx.ExecContext(ctx, `UPDATE payment_milestones SET amount = ? WHERE id = ?`, amount, id); err != nil {
			return fmt.Errorf("revise milestone: %w", err)
		}
	}
	if revision.newPeriodAmount == 0 {
		return nil
	}
	_, err = tx.ExecContext(ctx,
		`INSERT INTO payment_milestones (case_id, position, name, amount)
		 VALUES (?, (SELECT COALESCE(MAX(position), -1) + 1 FROM payment_milestones WHERE case_id = ? AND kind = ?), ?, ?)`,
		caseID, caseID, MilestoneConstruction, quoteRevisionPeriodName(version), revision.newPeriodAmount)
	if err != nil {
		return fmt.Errorf("insert quote revision milestone: %w", err)
	}
	return nil
}

func (s *Store) ListPaymentsForQuote(ctx context.Context, quote Quote) ([]PaymentMilestone, error) {
	payments, err := s.ListPayments(ctx, quote.CaseID)
	if err != nil {
		return payments, err
	}
	return s.PaymentsUnderQuote(ctx, quote, payments)
}

func (s *Store) PaymentsUnderQuote(ctx context.Context, quote Quote, payments []PaymentMilestone) ([]PaymentMilestone, error) {
	if quote.Status == QuoteSuperseded {
		return s.shownInstallments(ctx, quote)
	}
	if len(payments) == 0 || quote.Status == QuoteConfirmed {
		return payments, nil
	}
	revision, version, err := planQuoteRevision(ctx, s.db, quote.CaseID, quote.ID)
	if err != nil || revision.isEmpty() {
		return payments, err
	}
	for i := range payments {
		if amount, ok := revision.amounts[payments[i].ID]; ok {
			payments[i].Amount = amount
		}
	}
	if revision.newPeriodAmount > 0 {
		payments = append(payments, PaymentMilestone{
			CaseID: quote.CaseID, Kind: MilestoneConstruction, Name: quoteRevisionPeriodName(version), Amount: revision.newPeriodAmount, Status: domain.PaymentPending,
		})
	}
	return payments, nil
}
