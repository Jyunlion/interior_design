package store

import (
	"context"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	MaxPendingTransferReports = 3
	maxTransferNoteRunes      = 200
	maxTransferAgeDays        = 366
	transferReportRecorded    = "recorded"
	transferReportDismissed   = "dismissed"
	defaultTransferReporter   = "業主"
)

type TransferReportInput struct {
	Amount        int64  `json:"amount"`
	TransferredOn string `json:"transferredOn"`
	AccountLast5  string `json:"accountLast5"`
	Note          string `json:"note"`
}

type TransferReport struct {
	ID            int64     `json:"id"`
	Amount        int64     `json:"amount"`
	TransferredOn string    `json:"transferredOn"`
	AccountLast5  string    `json:"accountLast5"`
	Note          string    `json:"note"`
	ReportedBy    string    `json:"reportedBy"`
	ReportedAt    time.Time `json:"reportedAt"`
}

func (s *Store) normalizeTransferReport(input TransferReportInput) (TransferReportInput, error) {
	input.TransferredOn = strings.TrimSpace(input.TransferredOn)
	input.AccountLast5 = strings.TrimSpace(input.AccountLast5)
	input.Note = strings.TrimSpace(input.Note)
	transferred, err := time.Parse(time.DateOnly, input.TransferredOn)
	if err != nil {
		return input, fmt.Errorf("%w: transfer date must be YYYY-MM-DD", ErrInvalid)
	}
	today, err := time.Parse(time.DateOnly, s.Now().In(domain.Taipei).Format(time.DateOnly))
	if err != nil {
		return input, fmt.Errorf("transfer today: %w", err)
	}
	if transferred.After(today) {
		return input, fmt.Errorf("%w: transfer date cannot be in the future", ErrInvalid)
	}
	if transferred.Before(today.AddDate(0, 0, -maxTransferAgeDays)) {
		return input, fmt.Errorf("%w: transfer date is too old", ErrInvalid)
	}
	if input.AccountLast5 != "" && !isFiveDigits(input.AccountLast5) {
		return input, fmt.Errorf("%w: account last 5 digits must be 5 digits", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Note) > maxTransferNoteRunes {
		return input, fmt.Errorf("%w: transfer note is too long", ErrInvalid)
	}
	return input, nil
}

func isFiveDigits(text string) bool {
	if len(text) != 5 {
		return false
	}
	for _, r := range text {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

func (s *Store) ReportTransfer(ctx context.Context, milestoneID int64, input TransferReportInput) error {
	input, err := s.normalizeTransferReport(input)
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		var caseID, amount, paidAmount int64
		var requested, closed bool
		var clientName string
		err := tx.QueryRowContext(ctx,
			`SELECT m.case_id, m.amount, m.paid_amount, m.requested_at IS NOT NULL, m.paid_at IS NOT NULL, c.client_name
			 FROM payment_milestones m JOIN cases c ON c.id = m.case_id WHERE m.id = ? FOR UPDATE OF m`, milestoneID).
			Scan(&caseID, &amount, &paidAmount, &requested, &closed, &clientName)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if !requested || closed {
			return fmt.Errorf("%w: payment is not awaiting a transfer", ErrWrongState)
		}
		if input.Amount <= 0 || input.Amount > amount-paidAmount {
			return fmt.Errorf("%w: transfer amount must not exceed the amount due", ErrInvalid)
		}
		var pending int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM payment_transfer_reports WHERE milestone_id = ? AND resolution = ''`, milestoneID).Scan(&pending); err != nil {
			return fmt.Errorf("count pending transfer reports: %w", err)
		}
		if pending >= MaxPendingTransferReports {
			return fmt.Errorf("%w: too many pending transfer reports", ErrWrongState)
		}
		reporter := strings.TrimSpace(clientName)
		if reporter == "" {
			reporter = defaultTransferReporter
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO payment_transfer_reports (milestone_id, amount, transferred_on, account_last5, note, reported_by, reported_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`,
			milestoneID, input.Amount, input.TransferredOn, input.AccountLast5, input.Note, truncateRunes(reporter, 40), now); err != nil {
			return fmt.Errorf("insert transfer report: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
}

func (s *Store) DismissTransferReport(ctx context.Context, id int64) (PaymentMilestone, error) {
	var milestoneID int64
	err := s.inTx(ctx, func(tx *Tx) error {
		var err error
		milestoneID, err = lockPendingTransferReport(ctx, tx, id)
		if err != nil {
			return err
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`UPDATE payment_transfer_reports SET resolution = ?, resolved_at = ? WHERE id = ?`, transferReportDismissed, now, id); err != nil {
			return fmt.Errorf("dismiss transfer report: %w", err)
		}
		return touchMilestoneCase(ctx, tx, milestoneID, now)
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, milestoneID)
}

func (s *Store) RecordTransferReport(ctx context.Context, id int64, input PaymentInput) (PaymentMilestone, error) {
	if input.Method == PaymentMethodUnrecorded {
		input.Method = PaymentMethodTransfer
	}
	payment, err := newPaymentRecord(input)
	if err != nil {
		return PaymentMilestone{}, err
	}
	var milestoneID int64
	err = s.inTx(ctx, func(tx *Tx) error {
		var err error
		milestoneID, err = lockPendingTransferReport(ctx, tx, id)
		if err != nil {
			return err
		}
		paymentID, err := s.recordPayment(ctx, tx, milestoneID, payment)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE payment_transfer_reports SET resolution = ?, resolved_at = ?, payment_id = ? WHERE id = ?`,
			transferReportRecorded, s.timestamp(), paymentID, id); err != nil {
			return fmt.Errorf("link transfer report: %w", err)
		}
		return nil
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, milestoneID)
}

func lockPendingTransferReport(ctx context.Context, tx *Tx, id int64) (int64, error) {
	var milestoneID int64
	var resolution string
	err := tx.QueryRowContext(ctx,
		`SELECT milestone_id, resolution FROM payment_transfer_reports WHERE id = ? FOR UPDATE`, id).Scan(&milestoneID, &resolution)
	if err != nil {
		return 0, notFoundIfNoRows(err)
	}
	if resolution != "" {
		return 0, fmt.Errorf("%w: transfer report is already handled", ErrWrongState)
	}
	return milestoneID, nil
}

func touchMilestoneCase(ctx context.Context, tx *Tx, milestoneID int64, now string) error {
	var caseID int64
	if err := tx.QueryRowContext(ctx, `SELECT case_id FROM payment_milestones WHERE id = ?`, milestoneID).Scan(&caseID); err != nil {
		return notFoundIfNoRows(err)
	}
	return touchCase(ctx, tx, caseID, now)
}

func resolvePendingTransferReports(ctx context.Context, tx *Tx, milestoneID int64, now string) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE payment_transfer_reports SET resolution = ?, resolved_at = ? WHERE milestone_id = ? AND resolution = ''`,
		transferReportRecorded, now, milestoneID); err != nil {
		return fmt.Errorf("resolve transfer reports: %w", err)
	}
	return nil
}

func hasPendingTransferReport(ctx context.Context, tx *Tx, milestoneID int64) (bool, error) {
	var pending bool
	err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM payment_transfer_reports WHERE milestone_id = ? AND resolution = '')`, milestoneID).Scan(&pending)
	if err != nil {
		return false, fmt.Errorf("check pending transfer reports: %w", err)
	}
	return pending, nil
}

func pendingTransferReports(ctx context.Context, q queryer, filter string, arg any) (map[int64][]TransferReport, error) {
	result := map[int64][]TransferReport{}
	err := eachRow(ctx, q, "transfer reports",
		`SELECT r.milestone_id, r.id, r.amount, r.transferred_on, r.account_last5, r.note, r.reported_by, r.reported_at
		 FROM payment_transfer_reports r JOIN payment_milestones m ON m.id = r.milestone_id
		 WHERE `+filter+` AND r.resolution = '' AND m.paid_at IS NULL ORDER BY r.reported_at, r.id`, []any{arg},
		func(row rowScanner) error {
			var milestoneID int64
			var report TransferReport
			var reportedAt string
			if err := row.Scan(&milestoneID, &report.ID, &report.Amount, &report.TransferredOn, &report.AccountLast5, &report.Note,
				&report.ReportedBy, &reportedAt); err != nil {
				return err
			}
			report.ReportedAt = mustParseTime(reportedAt)
			result[milestoneID] = append(result[milestoneID], report)
			return nil
		})
	return result, err
}

func attachTransferReports(milestones []PaymentMilestone, reports map[int64][]TransferReport) {
	for i := range milestones {
		if pending := reports[milestones[i].ID]; pending != nil {
			milestones[i].TransferReports = pending
		}
	}
}
