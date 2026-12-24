package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

type TransferBatchPart struct {
	ReportID int64 `json:"reportId"`
	Amount   int64 `json:"amount"`
}

type TransferBatchInput struct {
	Amount       int64               `json:"amount"`
	PaidOn       string              `json:"paidOn"`
	AccountLast5 string              `json:"accountLast5"`
	Parts        []TransferBatchPart `json:"parts"`
}

type TransferBatchDismissal struct {
	Report     DismissedTransferReport `json:"report"`
	Names      []string                `json:"names"`
	ShareToken string                  `json:"shareToken"`
}

type transferTally map[int64]bool

func (t transferTally) count(batchID int64) int {
	if batchID != 0 && t[batchID] {
		return 0
	}
	t[batchID] = true
	return 1
}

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
	reportedAt    time.Time
}

func (s *Store) RecordTransferBatch(ctx context.Context, batchID int64, input TransferBatchInput) (TransferBatchResult, error) {
	result := TransferBatchResult{Receipts: []TransferBatchReceipt{}}
	err := s.inTx(ctx, func(tx *Tx) error {
		reports, err := lockPendingBatch(ctx, tx, batchID)
		if err != nil {
			return err
		}
		if err := input.applyTo(reports); err != nil {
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

func (i TransferBatchInput) applyTo(reports []batchReport) error {
	changed := fmt.Errorf("%w: the transfer changed since the page was opened", ErrContentChanged)
	if len(i.Parts) > 0 && len(i.Parts) != len(reports) {
		return changed
	}
	amounts := map[int64]int64{}
	for _, part := range i.Parts {
		amounts[part.ReportID] = part.Amount
	}
	var total int64
	for at := range reports {
		report := &reports[at]
		if len(i.Parts) > 0 {
			amount, found := amounts[report.id]
			if !found {
				return changed
			}
			report.amount = amount
		}
		if i.PaidOn != "" {
			report.transferredOn, report.accountLast5 = i.PaidOn, i.AccountLast5
		}
		total += report.amount
	}
	if i.Amount != 0 && i.Amount != total {
		return changed
	}
	return nil
}

func (s *Store) DismissTransferBatch(ctx context.Context, batchID int64, input TransferReportDismissInput) (TransferBatchDismissal, error) {
	reason := strings.TrimSpace(input.Reason)
	if utf8.RuneCountInString(reason) > maxDismissReasonRunes {
		return TransferBatchDismissal{}, fmt.Errorf("%w: dismiss reason is too long", ErrInvalid)
	}
	now := s.timestamp()
	result := TransferBatchDismissal{Names: []string{}, Report: DismissedTransferReport{Reason: reason, DismissedAt: mustParseTime(now)}}
	err := s.inTx(ctx, func(tx *Tx) error {
		reports, err := lockPendingBatch(ctx, tx, batchID)
		if err != nil {
			return err
		}
		ids, milestoneIDs := make([]int64, len(reports)), make([]int64, len(reports))
		for i, report := range reports {
			ids[i], milestoneIDs[i] = report.id, report.milestoneID
			result.Names = append(result.Names, report.milestoneName)
			result.Report.Amount += report.amount
			result.Report.TransferredOn, result.Report.ReportedAt = report.transferredOn, report.reportedAt
			if err := lockDesignFeesBeside(ctx, tx, report.milestoneID); err != nil {
				return err
			}
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE payment_transfer_reports SET resolution = ?, resolved_at = ?, dismiss_reason = ? WHERE id = ANY(?)`,
			transferReportDismissed, now, reason, ids); err != nil {
			return fmt.Errorf("dismiss transfer batch: %w", err)
		}
		caseID := reports[0].caseID
		if err := trimAgreedFeeAmong(ctx, tx, milestoneIDs, caseID, now); err != nil {
			return err
		}
		for _, milestoneID := range milestoneIDs {
			if result.ShareToken = activeShareToken(ctx, tx, SharePayment, milestoneID); result.ShareToken != "" {
				break
			}
		}
		return touchCase(ctx, tx, caseID, now)
	})
	return result, err
}

func trimAgreedFeeAmong(ctx context.Context, tx *Tx, milestoneIDs []int64, caseID int64, now string) error {
	var agreedID sql.NullInt64
	if err := tx.QueryRowContext(ctx,
		`SELECT MIN(id) FROM payment_milestones WHERE id = ANY(?) AND design_agreement_id IS NOT NULL`, milestoneIDs).Scan(&agreedID); err != nil {
		return fmt.Errorf("find agreed design fee: %w", err)
	}
	if !agreedID.Valid {
		return nil
	}
	return trimToSignedAgreement(ctx, tx, agreedID.Int64, caseID, now, 0)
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
		`SELECT r.id, r.milestone_id, m.case_id, `+installmentLabel+`, r.amount, r.transferred_on, r.account_last5, r.reported_at
		 FROM payment_transfer_reports r JOIN payment_milestones m ON m.id = r.milestone_id
		 WHERE r.batch_id = ? AND r.resolution = '' AND m.paid_at IS NULL
		 ORDER BY r.id FOR UPDATE OF r`, []any{batchID},
		func(row rowScanner) error {
			var report batchReport
			var reportedAt string
			if err := row.Scan(&report.id, &report.milestoneID, &report.caseID, &report.milestoneName, &report.amount, &report.transferredOn, &report.accountLast5, &reportedAt); err != nil {
				return err
			}
			report.reportedAt = mustParseTime(reportedAt)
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
