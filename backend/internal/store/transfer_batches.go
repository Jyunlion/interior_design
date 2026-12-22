package store

import (
	"context"
	"fmt"
)

type TransferBatchResult struct {
	Recorded int                    `json:"recorded"`
	Receipts []TransferBatchReceipt `json:"receipts"`
}

type TransferBatchReceipt struct {
	MilestoneID   int64  `json:"milestoneId"`
	MilestoneName string `json:"milestoneName"`
	Amount        int64  `json:"amount"`
	PaidOn        string `json:"paidOn"`
	ShareToken    string `json:"shareToken"`
}

type batchReport struct {
	id            int64
	milestoneID   int64
	caseID        int64
	milestoneName string
	amount        int64
	transferredOn string
	accountLast5  string
}

func (s *Store) RecordTransferBatch(ctx context.Context, batchID int64) (TransferBatchResult, error) {
	result := TransferBatchResult{Receipts: []TransferBatchReceipt{}}
	err := s.inTx(ctx, func(tx *Tx) error {
		reports, err := lockPendingBatch(ctx, tx, batchID)
		if err != nil {
			return err
		}
		for _, report := range reports {
			receipt, err := s.recordBatchReport(ctx, tx, report)
			if err != nil {
				return err
			}
			result.Receipts = append(result.Receipts, receipt)
		}
		result.Recorded = len(reports)
		return nil
	})
	return result, err
}

func (s *Store) recordBatchReport(ctx context.Context, tx *Tx, report batchReport) (TransferBatchReceipt, error) {
	payment, err := newPaymentRecord(PaymentInput{PaidAmount: report.amount, PaidOn: report.transferredOn, Method: PaymentMethodTransfer, AccountLast5: report.accountLast5})
	if err != nil {
		return TransferBatchReceipt{}, err
	}
	paymentID, err := s.recordPayment(ctx, tx, report.milestoneID, payment)
	if err != nil {
		return TransferBatchReceipt{}, err
	}
	now := s.timestamp()
	if _, err := tx.ExecContext(ctx,
		`UPDATE payment_transfer_reports SET resolution = ?, resolved_at = ?, payment_id = ? WHERE id = ?`,
		transferReportRecorded, now, paymentID, report.id); err != nil {
		return TransferBatchReceipt{}, fmt.Errorf("link batch transfer report: %w", err)
	}
	token, err := ensureShareLink(ctx, tx, report.caseID, SharePayment, report.milestoneID, now)
	if err != nil {
		return TransferBatchReceipt{}, err
	}
	return TransferBatchReceipt{MilestoneID: report.milestoneID, MilestoneName: report.milestoneName, Amount: report.amount, PaidOn: report.transferredOn, ShareToken: token}, nil
}

func lockPendingBatch(ctx context.Context, tx *Tx, batchID int64) ([]batchReport, error) {
	var exists bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM payment_transfer_reports WHERE batch_id = ?)`, batchID).Scan(&exists); err != nil {
		return nil, fmt.Errorf("find transfer batch: %w", err)
	}
	if !exists {
		return nil, ErrNotFound
	}
	reports := []batchReport{}
	err := eachRow(ctx, tx, "transfer batch",
		`SELECT r.id, r.milestone_id, m.case_id, `+installmentLabel+`, r.amount, r.transferred_on, r.account_last5
		 FROM payment_transfer_reports r JOIN payment_milestones m ON m.id = r.milestone_id
		 WHERE r.batch_id = ? AND r.resolution = '' AND m.paid_at IS NULL
		 ORDER BY r.id FOR UPDATE OF r`, []any{batchID},
		func(row rowScanner) error {
			var report batchReport
			if err := row.Scan(&report.id, &report.milestoneID, &report.caseID, &report.milestoneName, &report.amount, &report.transferredOn, &report.accountLast5); err != nil {
				return err
			}
			reports = append(reports, report)
			return nil
		})
	if err != nil {
		return nil, err
	}
	if len(reports) == 0 {
		return nil, fmt.Errorf("%w: transfer batch is already handled", ErrWrongState)
	}
	return reports, nil
}
