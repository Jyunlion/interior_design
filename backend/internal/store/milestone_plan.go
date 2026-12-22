package store

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type SplitBasis string

const (
	SplitBasisNone     SplitBasis = ""
	SplitBasisQuote    SplitBasis = "quote"
	SplitBasisContract SplitBasis = "contract"
)

type MilestoneSplitBase struct {
	Total int64      `json:"total"`
	Basis SplitBasis `json:"basis"`
}

func (s *Store) MilestoneSplitBase(ctx context.Context, caseID int64) (MilestoneSplitBase, error) {
	var confirmed bool
	var contract int64
	var latest sql.NullInt64
	err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM quotes WHERE case_id = ? AND status = ?),
		   COALESCE((SELECT total FROM quotes q WHERE q.case_id = ? AND q.status = ? ORDER BY q.version DESC LIMIT 1), 0) +
		   COALESCE((SELECT SUM(total) FROM change_orders o WHERE o.case_id = ? AND o.status = ?), 0),
		   (SELECT total FROM quotes WHERE case_id = ? ORDER BY version DESC LIMIT 1)`,
		caseID, QuoteConfirmed, caseID, QuoteConfirmed, caseID, ChangeOrderApproved, caseID).Scan(&confirmed, &contract, &latest)
	if err != nil {
		return MilestoneSplitBase{}, fmt.Errorf("milestone split base: %w", err)
	}
	switch {
	case confirmed:
		return MilestoneSplitBase{Total: contract, Basis: SplitBasisContract}, nil
	case latest.Valid:
		return MilestoneSplitBase{Total: latest.Int64, Basis: SplitBasisQuote}, nil
	}
	return MilestoneSplitBase{}, nil
}

func rescalePlannedMilestones(ctx context.Context, tx *Tx, caseID, oldTotal, newTotal int64) error {
	if oldTotal == newTotal {
		return nil
	}
	var confirmed, billed int
	if err := tx.QueryRowContext(ctx,
		`SELECT (SELECT COUNT(*) FROM quotes WHERE case_id = ? AND status = ?),
		        (SELECT COUNT(*) FROM payment_milestones WHERE case_id = ? AND kind = ? AND (requested_at IS NOT NULL OR paid_at IS NOT NULL OR paid_amount > 0))`,
		caseID, QuoteConfirmed, caseID, MilestoneConstruction).Scan(&confirmed, &billed); err != nil {
		return fmt.Errorf("check planned milestones: %w", err)
	}
	if confirmed > 0 || billed > 0 {
		return nil
	}
	planned, err := openMilestones(ctx, tx, caseID)
	if err != nil || len(planned) == 0 {
		return err
	}
	for i, amount := range replannedAmounts(planned, oldTotal, newTotal) {
		if _, err := tx.ExecContext(ctx, `UPDATE payment_milestones SET amount = ? WHERE id = ?`, amount, planned[i].id); err != nil {
			return fmt.Errorf("rescale milestone: %w", err)
		}
	}
	return nil
}

func replannedAmounts(planned []openMilestone, oldTotal, newTotal int64) []int64 {
	amounts := make([]int64, len(planned))
	shares := make([]int64, len(planned))
	for i, milestone := range planned {
		amounts[i], shares[i] = milestone.amount, milestone.percentMilli
	}
	switch {
	case domain.IsPercentSplit(amounts, shares):
		return domain.SplitByShares(newTotal, shares)
	case oldTotal > 0:
		return scaleAmounts(amounts, oldTotal, newTotal)
	default:
		return amounts
	}
}

func scaleAmounts(amounts []int64, oldTotal, newTotal int64) []int64 {
	var sum int64
	for _, amount := range amounts {
		sum += amount
	}
	target := roundedShare(sum, newTotal, oldTotal)
	scaled := make([]int64, len(amounts))
	var allocated int64
	for i, amount := range amounts {
		scaled[i] = roundedShare(amount, newTotal, oldTotal)
		if i == len(amounts)-1 {
			scaled[i] = max(target-allocated, 0)
		}
		allocated += scaled[i]
	}
	return scaled
}

func roundedShare(amount, numerator, denominator int64) int64 {
	return (2*amount*numerator + denominator) / (2 * denominator)
}

type ChangeOrderBillingPeriod struct {
	Number int    `json:"number"`
	Name   string `json:"name"`
}

type ChangeOrderBilling struct {
	Merged    bool                       `json:"merged"`
	NewPeriod bool                       `json:"newPeriod,omitempty"`
	Periods   []ChangeOrderBillingPeriod `json:"periods"`
	Overpaid  int64                      `json:"overpaid,omitempty"`
}

type numberedMilestone struct {
	id     int64
	number int
	name   string
	amount int64
	open   bool
}

func (s *Store) changeOrderBilling(ctx context.Context, order ChangeOrder) (*ChangeOrderBilling, error) {
	if order.Total == 0 || order.Status == ChangeOrderRejected {
		return nil, nil
	}
	milestones, err := numberedMilestones(ctx, s.db, order.CaseID)
	if err != nil || len(milestones) == 0 {
		return nil, err
	}
	if order.Status == ChangeOrderApproved {
		return mergedBilling(ctx, s.db, order.ID, milestones)
	}
	return withOverpaid(ctx, s.db, order.CaseID, pendingBilling(milestones, order.Total, newPeriodName(order.Number, order.Title)), order.Total)
}

func withOverpaid(ctx context.Context, q queryer, caseID int64, billing *ChangeOrderBilling, total int64) (*ChangeOrderBilling, error) {
	if total >= 0 {
		return billing, nil
	}
	current, ready, err := computeSettlement(ctx, q, caseID)
	if err != nil || !ready {
		return billing, err
	}
	refunded, err := refundTotals(ctx, q, []int64{caseID})
	if err != nil {
		return nil, err
	}
	billing.Overpaid = domain.RefundableAmount(current.Balance+total, refunded[caseID])
	return billing, nil
}

func newPeriodName(number int64, title string) string {
	return fmt.Sprintf("追加 #%d %s", number, title)
}

func pendingBilling(milestones []numberedMilestone, total int64, newPeriod string) *ChangeOrderBilling {
	var open []numberedMilestone
	for _, milestone := range milestones {
		if milestone.open {
			open = append(open, milestone)
		}
	}
	billing := &ChangeOrderBilling{Periods: []ChangeOrderBillingPeriod{}}
	if total > 0 {
		if len(open) == 0 {
			billing.NewPeriod = true
			billing.Periods = append(billing.Periods, ChangeOrderBillingPeriod{Number: len(milestones) + 1, Name: newPeriod})
			return billing
		}
		billing.Periods = append(billing.Periods, ChangeOrderBillingPeriod{Number: open[0].number, Name: open[0].name})
		return billing
	}
	remaining := -total
	for i := len(open) - 1; i >= 0 && remaining > 0; i-- {
		if open[i].amount == 0 {
			continue
		}
		billing.Periods = append(billing.Periods, ChangeOrderBillingPeriod{Number: open[i].number, Name: open[i].name})
		remaining -= min(open[i].amount, remaining)
	}
	return billing
}

type ChangeOrderBillingPreview struct {
	Billing *ChangeOrderBilling `json:"billing"`
}

func (s *Store) PreviewChangeOrderBilling(ctx context.Context, caseID, changeOrderID, amount int64, title string) (ChangeOrderBillingPreview, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return ChangeOrderBillingPreview{}, err
	}
	if amount == 0 {
		return ChangeOrderBillingPreview{}, nil
	}
	var number int64
	var err error
	if changeOrderID > 0 {
		err = s.db.QueryRowContext(ctx, `SELECT number FROM change_orders WHERE id = ? AND case_id = ?`, changeOrderID, caseID).Scan(&number)
	} else {
		err = s.db.QueryRowContext(ctx, `SELECT COALESCE(MAX(number), 0) + 1 FROM change_orders WHERE case_id = ?`, caseID).Scan(&number)
	}
	if err != nil {
		return ChangeOrderBillingPreview{}, fmt.Errorf("change order number: %w", notFoundIfNoRows(err))
	}
	milestones, err := numberedMilestones(ctx, s.db, caseID)
	if err != nil || len(milestones) == 0 {
		return ChangeOrderBillingPreview{}, err
	}
	billing, err := withOverpaid(ctx, s.db, caseID, pendingBilling(milestones, amount, newPeriodName(number, title)), amount)
	return ChangeOrderBillingPreview{Billing: billing}, err
}

func numberedMilestones(ctx context.Context, db queryer, caseID int64) ([]numberedMilestone, error) {
	rows, err := db.QueryContext(ctx,
		`SELECT id, name, amount, requested_at IS NULL AND paid_at IS NULL FROM payment_milestones WHERE case_id = ? AND kind = ? ORDER BY position`,
		caseID, MilestoneConstruction)
	if err != nil {
		return nil, fmt.Errorf("list numbered milestones: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var milestones []numberedMilestone
	for rows.Next() {
		milestone := numberedMilestone{number: len(milestones) + 1}
		if err := rows.Scan(&milestone.id, &milestone.name, &milestone.amount, &milestone.open); err != nil {
			return nil, fmt.Errorf("scan numbered milestone: %w", err)
		}
		milestones = append(milestones, milestone)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate numbered milestones: %w", err)
	}
	return milestones, nil
}

func mergedBilling(ctx context.Context, db queryer, changeOrderID int64, milestones []numberedMilestone) (*ChangeOrderBilling, error) {
	rows, err := db.QueryContext(ctx, `SELECT milestone_id FROM payment_adjustments WHERE change_order_id = ? ORDER BY id`, changeOrderID)
	if err != nil {
		return nil, fmt.Errorf("list change order adjustments: %w", err)
	}
	defer func() { _ = rows.Close() }()
	billing := &ChangeOrderBilling{Merged: true, Periods: []ChangeOrderBillingPeriod{}}
	for rows.Next() {
		var milestoneID int64
		if err := rows.Scan(&milestoneID); err != nil {
			return nil, fmt.Errorf("scan change order adjustment: %w", err)
		}
		for _, milestone := range milestones {
			if milestone.id == milestoneID {
				billing.Periods = append(billing.Periods, ChangeOrderBillingPeriod{Number: milestone.number, Name: milestone.name})
			}
		}
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate change order adjustments: %w", err)
	}
	if len(billing.Periods) == 0 {
		return nil, nil
	}
	return billing, nil
}
