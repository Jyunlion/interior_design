package store

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
)

type TransferBillInput struct {
	MilestoneID int64 `json:"milestoneId"`
	Amount      int64 `json:"amount"`
}

func (s *Store) reportTransferForBills(ctx context.Context, form sentForm, input TransferReportInput) error {
	if err := checkBillSplit(input); err != nil {
		return err
	}
	linkMilestoneID, caseID := form.targetID, form.caseID
	_, err := s.createOnce(ctx, form, func(tx *Tx) (int64, error) {
		var clientName string
		if err := tx.QueryRowContext(ctx, `SELECT client_name FROM cases WHERE id = ?`, caseID).Scan(&clientName); err != nil {
			return 0, notFoundIfNoRows(err)
		}
		targets, err := lockedTransferTargets(ctx, tx, caseID)
		if err != nil {
			return 0, err
		}
		allocations, err := allocateToBills(targets, input.Bills)
		if err != nil {
			return 0, err
		}
		photoID, err := claimTransferPhoto(ctx, tx, linkMilestoneID, input.PhotoIDs)
		if err != nil {
			return 0, err
		}
		now := s.timestamp()
		if err := insertTransferBatch(ctx, tx, allocations, input, transferReporter(clientName), now, linkMilestoneID, photoID); err != nil {
			return 0, err
		}
		return 0, touchCase(ctx, tx, caseID, now)
	})
	return err
}

func checkBillSplit(input TransferReportInput) error {
	seen := map[int64]bool{}
	left := input.Amount
	for _, bill := range input.Bills {
		if seen[bill.MilestoneID] || bill.Amount <= 0 || bill.Amount > left {
			return fmt.Errorf("%w: transfer split does not add up", ErrInvalid)
		}
		seen[bill.MilestoneID] = true
		left -= bill.Amount
	}
	if left != 0 {
		return fmt.Errorf("%w: transfer split does not add up", ErrInvalid)
	}
	return nil
}

func allocateToBills(targets []settlementTarget, bills []TransferBillInput) ([]settlementAllocation, error) {
	allocations := make([]settlementAllocation, 0, len(bills))
	for _, bill := range bills {
		at := slices.IndexFunc(targets, func(target settlementTarget) bool { return target.milestoneID == bill.MilestoneID })
		if at < 0 || bill.Amount > targets[at].room() {
			return nil, fmt.Errorf("%w: the bills changed since the page was opened", ErrContentChanged)
		}
		allocations = append(allocations, settlementAllocation{milestoneID: bill.MilestoneID, amount: bill.Amount})
	}
	return allocations, nil
}

func lockedTransferTargets(ctx context.Context, tx *Tx, caseID int64) ([]settlementTarget, error) {
	if _, err := tx.ExecContext(ctx,
		`SELECT id FROM payment_milestones WHERE case_id = ? AND requested_at IS NOT NULL AND paid_at IS NULL ORDER BY id FOR UPDATE`, caseID); err != nil {
		return nil, fmt.Errorf("lock requested payments: %w", err)
	}
	return settlementTargets(ctx, tx, caseID)
}

func insertTransferBatch(ctx context.Context, tx *Tx, allocations []settlementAllocation, input TransferReportInput, reporter, now string, photoMilestone int64, photoID sql.NullInt64) error {
	ids := make([]int64, 0, len(allocations))
	onPhotoMilestone := func(allocation settlementAllocation) bool { return allocation.milestoneID == photoMilestone }
	withPhoto := max(slices.IndexFunc(allocations, onPhotoMilestone), 0)
	for at, allocation := range allocations {
		var photo sql.NullInt64
		if at == withPhoto {
			photo = photoID
		}
		id, err := insertTransferReport(ctx, tx, allocation.milestoneID, allocation.amount, input, reporter, now, photo)
		if err != nil {
			return err
		}
		ids = append(ids, id)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE payment_transfer_reports SET batch_id = ? WHERE id = ANY(?)`, ids[0], ids); err != nil {
		return fmt.Errorf("group transfer reports: %w", err)
	}
	return nil
}
