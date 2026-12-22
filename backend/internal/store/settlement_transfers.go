package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
)

type SettlementTransferLine struct {
	Name     string `json:"name"`
	Due      int64  `json:"due"`
	Reported int64  `json:"reported"`
}

type SettlementTransfer struct {
	Lines           []SettlementTransferLine `json:"lines"`
	Reportable      int64                    `json:"reportable"`
	Reported        int64                    `json:"reported"`
	DismissedReport *DismissedTransferReport `json:"dismissedReport,omitempty"`
}

type settlementTarget struct {
	milestoneID int64
	name        string
	due         int64
	reported    int64
	pending     int
}

func (t settlementTarget) room() int64 {
	if t.pending >= MaxPendingTransferReports {
		return 0
	}
	return max(t.due-t.reported, 0)
}

func settlementTargets(ctx context.Context, q queryer, caseID int64, lock string) ([]settlementTarget, error) {
	targets := []settlementTarget{}
	err := eachRow(ctx, q, "settlement transfer targets",
		`SELECT m.id, `+installmentLabel+`, m.amount - m.paid_amount,
		   (SELECT COUNT(*) FROM payment_transfer_reports r WHERE r.milestone_id = m.id AND r.resolution = ''),
		   (SELECT COALESCE(SUM(r.amount), 0) FROM payment_transfer_reports r WHERE r.milestone_id = m.id AND r.resolution = '')
		 FROM payment_milestones m
		 WHERE m.case_id = ? AND m.requested_at IS NOT NULL AND m.paid_at IS NULL
		 ORDER BY m.requested_at, m.position, m.id`+lock, []any{caseID},
		func(row rowScanner) error {
			var target settlementTarget
			if err := row.Scan(&target.milestoneID, &target.name, &target.due, &target.pending, &target.reported); err != nil {
				return err
			}
			targets = append(targets, target)
			return nil
		})
	return targets, err
}

func (s *Store) SettlementTransfer(ctx context.Context, caseID int64) (SettlementTransfer, error) {
	targets, err := settlementTargets(ctx, s.db, caseID, "")
	if err != nil {
		return SettlementTransfer{}, err
	}
	result := SettlementTransfer{Lines: []SettlementTransferLine{}}
	for _, target := range targets {
		result.Lines = append(result.Lines, SettlementTransferLine{Name: target.name, Due: target.due, Reported: target.reported})
		result.Reportable += target.room()
		result.Reported += target.reported
	}
	dismissed, err := s.recentDismissedReports(ctx, `m.case_id = ?`, caseID)
	if err != nil {
		return SettlementTransfer{}, err
	}
	for _, report := range dismissed {
		if result.DismissedReport == nil || report.DismissedAt.After(result.DismissedReport.DismissedAt) {
			result.DismissedReport = report
		}
	}
	return result, nil
}

func (s *Store) ReportSettlementTransfer(ctx context.Context, caseID int64, input TransferReportInput) error {
	input, err := s.normalizeTransferReport(input)
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		var clientName string
		if err := tx.QueryRowContext(ctx, `SELECT client_name FROM cases WHERE id = ?`, caseID).Scan(&clientName); err != nil {
			return notFoundIfNoRows(err)
		}
		targets, err := settlementTargets(ctx, tx, caseID, ` FOR UPDATE OF m`)
		if err != nil {
			return err
		}
		allocations, err := allocateSettlementTransfer(targets, input.Amount)
		if err != nil {
			return err
		}
		photoMilestone, err := settlementPhotoMilestone(ctx, tx, input.PhotoIDs, allocations)
		if err != nil {
			return err
		}
		now := s.timestamp()
		reporter := transferReporter(clientName)
		ids := make([]int64, 0, len(allocations))
		for _, allocation := range allocations {
			var photoID sql.NullInt64
			if allocation.milestoneID == photoMilestone {
				photoID = sql.NullInt64{Int64: input.PhotoIDs[0], Valid: true}
			}
			id, err := insertTransferReport(ctx, tx, allocation.milestoneID, allocation.amount, input, reporter, now, photoID)
			if err != nil {
				return err
			}
			ids = append(ids, id)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE payment_transfer_reports SET batch_id = ? WHERE id = ANY(?)`, ids[0], ids); err != nil {
			return fmt.Errorf("group settlement transfer reports: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
}

type settlementAllocation struct {
	milestoneID int64
	amount      int64
}

func allocateSettlementTransfer(targets []settlementTarget, amount int64) ([]settlementAllocation, error) {
	var room int64
	for _, target := range targets {
		room += target.room()
	}
	if room == 0 {
		return nil, fmt.Errorf("%w: nothing is awaiting a transfer", ErrWrongState)
	}
	if amount <= 0 || amount > room {
		return nil, fmt.Errorf("%w: transfer amount must not exceed the amount due", ErrInvalid)
	}
	allocations := []settlementAllocation{}
	left := amount
	for _, target := range targets {
		part := min(target.room(), left)
		if part <= 0 {
			continue
		}
		allocations = append(allocations, settlementAllocation{milestoneID: target.milestoneID, amount: part})
		left -= part
	}
	return allocations, nil
}

func settlementPhotoMilestone(ctx context.Context, tx *Tx, photoIDs []int64, allocations []settlementAllocation) (int64, error) {
	if len(photoIDs) == 0 {
		return 0, nil
	}
	for _, allocation := range allocations {
		_, err := claimTransferPhoto(ctx, tx, allocation.milestoneID, photoIDs)
		if errors.Is(err, ErrInvalid) {
			continue
		}
		if err != nil {
			return 0, err
		}
		return allocation.milestoneID, nil
	}
	return 0, fmt.Errorf("%w: photo %d is not a screenshot for this settlement", ErrInvalid, photoIDs[0])
}

func (s *Store) SaveSettlementTransferPhoto(ctx context.Context, caseID int64, contentType string, data io.Reader) (Photo, error) {
	targets, err := settlementTargets(ctx, s.db, caseID, "")
	if err != nil {
		return Photo{}, err
	}
	for _, target := range targets {
		if target.room() > 0 {
			if err := s.checkClientPhotoRoom(ctx, caseID); err != nil {
				return Photo{}, err
			}
			return s.savePhoto(ctx, caseID, contentType, data, photoOrigin{client: true, transferMilestone: sql.NullInt64{Int64: target.milestoneID, Valid: true}})
		}
	}
	return Photo{}, fmt.Errorf("%w: nothing is awaiting a transfer", ErrWrongState)
}
