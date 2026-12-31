package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	MaxPendingTransferReports = 3
	maxTransferNoteRunes      = 200
	maxTransferAgeDays        = 366
	maxDismissReasonRunes     = 100
	MaxTransferReportPhotos   = 1
	DismissNoticeDays         = 14
	transferReportRecorded    = "recorded"
	transferReportDismissed   = "dismissed"
	defaultTransferReporter   = "業主"
)

type TransferReportInput struct {
	Amount        int64   `json:"amount"`
	TransferredOn string  `json:"transferredOn"`
	AccountLast5  string  `json:"accountLast5"`
	Note          string  `json:"note"`
	PhotoIDs      []int64 `json:"photoIds"`

	Bills []TransferBillInput `json:"bills"`
}

type TransferReport struct {
	ID            int64     `json:"id"`
	Amount        int64     `json:"amount"`
	TransferredOn string    `json:"transferredOn"`
	AccountLast5  string    `json:"accountLast5"`
	Note          string    `json:"note"`
	ReportedBy    string    `json:"reportedBy"`
	ReportedAt    time.Time `json:"reportedAt"`
	PhotoID       *int64    `json:"photoId,omitempty"`
	BatchID       *int64    `json:"batchId,omitempty"`
	BatchTotal    int64     `json:"batchTotal,omitempty"`
}

type TransferReportDismissInput struct {
	Reason string `json:"reason"`
}

type DismissedTransferReport struct {
	Amount        int64     `json:"amount"`
	TransferredOn string    `json:"transferredOn"`
	ReportedAt    time.Time `json:"reportedAt"`
	Reason        string    `json:"reason"`
	DismissedAt   time.Time `json:"dismissedAt"`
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
	if len(input.PhotoIDs) > MaxTransferReportPhotos {
		return input, fmt.Errorf("%w: only one transfer screenshot is allowed", ErrInvalid)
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

func (s *Store) ReportTransfer(ctx context.Context, milestoneID int64, input TransferReportInput, key string) error {
	caseID, err := s.caseOfMilestone(ctx, milestoneID)
	if err != nil {
		return err
	}
	form := sentForm{kind: formTransferReport, caseID: caseID, targetID: milestoneID, key: key, content: input}
	input, err = s.normalizeTransferReport(input)
	if err != nil {
		return err
	}
	if len(input.Bills) > 0 {
		return s.reportTransferForBills(ctx, form, input)
	}
	_, err = s.createOnce(ctx, form, func(tx *Tx) (int64, error) {
		var amount, paidAmount int64
		var requested, closed bool
		var clientName string
		err := tx.QueryRowContext(ctx,
			`SELECT m.amount, m.paid_amount, m.requested_at IS NOT NULL, m.paid_at IS NOT NULL, c.client_name
			 FROM payment_milestones m JOIN cases c ON c.id = m.case_id WHERE m.id = ? FOR UPDATE OF m`, milestoneID).
			Scan(&amount, &paidAmount, &requested, &closed, &clientName)
		if err != nil {
			return 0, notFoundIfNoRows(err)
		}
		if !requested || closed {
			return 0, fmt.Errorf("%w: payment is not awaiting a transfer", ErrWrongState)
		}
		if input.Amount <= 0 || input.Amount > amount-paidAmount {
			return 0, fmt.Errorf("%w: transfer amount must not exceed the amount due", ErrInvalid)
		}
		pending, _, err := pendingTransferLoad(ctx, tx, milestoneID)
		if err != nil {
			return 0, err
		}
		if pending >= MaxPendingTransferReports {
			return 0, fmt.Errorf("%w: too many pending transfer reports", ErrWrongState)
		}
		photoID, err := claimTransferPhoto(ctx, tx, milestoneID, input.PhotoIDs)
		if err != nil {
			return 0, err
		}
		now := s.timestamp()
		id, err := insertTransferReport(ctx, tx, milestoneID, input.Amount, input, transferReporter(clientName), now, photoID)
		if err != nil {
			return 0, err
		}
		return id, touchCase(ctx, tx, caseID, now)
	})
	return err
}

func transferReporter(clientName string) string {
	reporter := strings.TrimSpace(clientName)
	if reporter == "" {
		reporter = defaultTransferReporter
	}
	return truncateRunes(reporter, maxSignerNameRunes)
}

func pendingTransferLoad(ctx context.Context, tx *Tx, milestoneID int64) (int, int64, error) {
	var count int
	var amount int64
	if err := tx.QueryRowContext(ctx,
		`SELECT COUNT(*), COALESCE(SUM(amount), 0) FROM payment_transfer_reports WHERE milestone_id = ? AND resolution = ''`, milestoneID).Scan(&count, &amount); err != nil {
		return 0, 0, fmt.Errorf("count pending transfer reports: %w", err)
	}
	return count, amount, nil
}

func insertTransferReport(ctx context.Context, tx *Tx, milestoneID, amount int64, input TransferReportInput, reporter, now string, photoID sql.NullInt64) (int64, error) {
	var id int64
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO payment_transfer_reports (milestone_id, amount, transferred_on, account_last5, note, reported_by, reported_at, photo_id)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		milestoneID, amount, input.TransferredOn, input.AccountLast5, input.Note, reporter, now, photoID).Scan(&id); err != nil {
		return 0, fmt.Errorf("insert transfer report: %w", err)
	}
	return id, nil
}

func claimTransferPhoto(ctx context.Context, tx *Tx, milestoneID int64, photoIDs []int64) (sql.NullInt64, error) {
	if len(photoIDs) == 0 {
		return sql.NullInt64{}, nil
	}
	var id int64
	err := tx.QueryRowContext(ctx,
		`SELECT p.id FROM photos p WHERE p.id = ? AND p.transfer_milestone_id = ?
		   AND NOT EXISTS (SELECT 1 FROM payment_transfer_reports r WHERE r.photo_id = p.id) FOR UPDATE`,
		photoIDs[0], milestoneID).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return sql.NullInt64{}, fmt.Errorf("%w: photo %d is not a screenshot for this payment", ErrInvalid, photoIDs[0])
	}
	if err != nil {
		return sql.NullInt64{}, fmt.Errorf("claim transfer photo: %w", err)
	}
	return sql.NullInt64{Int64: id, Valid: true}, nil
}

func (s *Store) SaveTransferPhoto(ctx context.Context, milestoneID int64, contentType string, data io.Reader) (Photo, error) {
	var caseID int64
	var awaiting bool
	err := s.db.QueryRowContext(ctx,
		`SELECT case_id, requested_at IS NOT NULL AND paid_at IS NULL FROM payment_milestones WHERE id = ?`, milestoneID).Scan(&caseID, &awaiting)
	if err != nil {
		return Photo{}, notFoundIfNoRows(err)
	}
	if !awaiting {
		others, err := settlementTargets(ctx, s.db, caseID)
		if err != nil {
			return Photo{}, err
		}
		if !slices.ContainsFunc(others, func(other settlementTarget) bool { return other.room() > 0 }) {
			return Photo{}, fmt.Errorf("%w: payment is not awaiting a transfer", ErrWrongState)
		}
	}
	if err := s.checkClientPhotoRoom(ctx, caseID); err != nil {
		return Photo{}, err
	}
	return s.savePhoto(ctx, caseID, contentType, data, photoOrigin{client: true, transferMilestone: sql.NullInt64{Int64: milestoneID, Valid: true}})
}

func (s *Store) DismissTransferReport(ctx context.Context, id int64, input TransferReportDismissInput) (PaymentMilestone, error) {
	reason := strings.TrimSpace(input.Reason)
	if utf8.RuneCountInString(reason) > maxDismissReasonRunes {
		return PaymentMilestone{}, fmt.Errorf("%w: dismiss reason is too long", ErrInvalid)
	}
	var milestoneID int64
	err := s.inTx(ctx, func(tx *Tx) error {
		var err error
		milestoneID, err = lockPendingTransferReport(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := lockDesignFeesBeside(ctx, tx, milestoneID); err != nil {
			return err
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`UPDATE payment_transfer_reports SET resolution = ?, resolved_at = ?, dismiss_reason = ? WHERE id = ?`,
			transferReportDismissed, now, reason, id); err != nil {
			return fmt.Errorf("dismiss transfer report: %w", err)
		}
		progress, err := lockPaymentProgress(ctx, tx, milestoneID)
		if err != nil {
			return err
		}
		if err := trimToSignedAgreement(ctx, tx, milestoneID, progress.caseID, now, milestoneID); err != nil {
			return err
		}
		return touchMilestoneCase(ctx, tx, milestoneID, now)
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, milestoneID)
}

func (s *Store) RecordTransferReport(ctx context.Context, id int64, input PaymentInput, key string) (PaymentMilestone, error) {
	if input.Method == PaymentMethodUnrecorded {
		input.Method = PaymentMethodTransfer
	}
	payment, err := newPaymentRecord(input)
	if err != nil {
		return PaymentMilestone{}, err
	}
	var milestoneID, caseID int64
	if err := s.db.QueryRowContext(ctx,
		`SELECT m.id, m.case_id FROM payment_transfer_reports r JOIN payment_milestones m ON m.id = r.milestone_id WHERE r.id = ?`, id).Scan(&milestoneID, &caseID); err != nil {
		return PaymentMilestone{}, notFoundIfNoRows(err)
	}
	form := sentForm{kind: formReportedPayment, caseID: caseID, targetID: id, key: key, content: input}
	_, err = s.createOnce(ctx, form, func(tx *Tx) (int64, error) {
		if _, err := lockPendingTransferReport(ctx, tx, id); err != nil {
			return 0, err
		}
		paymentID, err := s.recordPayment(ctx, tx, milestoneID, payment)
		if err != nil {
			return 0, err
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE payment_transfer_reports SET resolution = ?, resolved_at = ?, payment_id = ? WHERE id = ?`,
			transferReportRecorded, s.timestamp(), paymentID, id); err != nil {
			return 0, fmt.Errorf("link transfer report: %w", err)
		}
		return paymentID, nil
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
	tx.later(`UPDATE payment_transfer_reports SET resolution = ?, resolved_at = ? WHERE milestone_id = ? AND resolution = ''`,
		transferReportRecorded, now, milestoneID)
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

func pendingTransferReports(ctx context.Context, q queryer, filter string, args ...any) (map[int64][]TransferReport, error) {
	result := map[int64][]TransferReport{}
	err := eachRow(ctx, q, "transfer reports",
		`SELECT r.milestone_id, r.id, r.amount, r.transferred_on, r.account_last5, r.note, r.reported_by, r.reported_at, r.photo_id, r.batch_id,
		   COALESCE((SELECT SUM(b.amount) FROM payment_transfer_reports b JOIN payment_milestones bm ON bm.id = b.milestone_id
		     WHERE b.batch_id = r.batch_id AND b.resolution = '' AND bm.paid_at IS NULL), 0)
		 FROM payment_transfer_reports r JOIN payment_milestones m ON m.id = r.milestone_id
		 WHERE `+filter+` AND r.resolution = '' AND m.paid_at IS NULL ORDER BY r.reported_at, r.id`, args,
		func(row rowScanner) error {
			var milestoneID int64
			var report TransferReport
			var reportedAt string
			var photoID, batchID sql.NullInt64
			if err := row.Scan(&milestoneID, &report.ID, &report.Amount, &report.TransferredOn, &report.AccountLast5, &report.Note,
				&report.ReportedBy, &reportedAt, &photoID, &batchID, &report.BatchTotal); err != nil {
				return err
			}
			report.ReportedAt = mustParseTime(reportedAt)
			if photoID.Valid {
				report.PhotoID = &photoID.Int64
			}
			if batchID.Valid {
				report.BatchID = &batchID.Int64
			}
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

func (s *Store) recentDismissedReports(ctx context.Context, filter string, args ...any) (map[int64]*DismissedTransferReport, error) {
	since := formatTime(s.Now().AddDate(0, 0, -DismissNoticeDays))
	result := map[int64]*DismissedTransferReport{}
	err := eachRow(ctx, s.db, "dismissed transfer reports",
		`SELECT DISTINCT ON (r.milestone_id) r.milestone_id,
		   COALESCE((SELECT SUM(b.amount) FROM payment_transfer_reports b WHERE b.batch_id = r.batch_id AND b.resolution = r.resolution AND b.resolved_at = r.resolved_at), r.amount),
		   r.transferred_on, r.reported_at, r.dismiss_reason, r.resolved_at
		 FROM payment_transfer_reports r JOIN payment_milestones m ON m.id = r.milestone_id
		 WHERE r.resolution = ? AND r.resolved_at >= ? AND `+awaitingClientPayment+` AND `+filter+`
		   AND NOT EXISTS (SELECT 1 FROM payment_transfer_reports n WHERE n.milestone_id = r.milestone_id AND n.id > r.id)
		   AND NOT EXISTS (SELECT 1 FROM milestone_payments p WHERE p.milestone_id = r.milestone_id AND p.recorded_at > r.resolved_at)
		 ORDER BY r.milestone_id, r.resolved_at DESC, r.id DESC`, append([]any{transferReportDismissed, since}, args...),
		func(row rowScanner) error {
			var milestoneID int64
			var report DismissedTransferReport
			var reportedAt, dismissedAt string
			if err := row.Scan(&milestoneID, &report.Amount, &report.TransferredOn, &reportedAt, &report.Reason, &dismissedAt); err != nil {
				return err
			}
			report.ReportedAt = mustParseTime(reportedAt)
			report.DismissedAt = mustParseTime(dismissedAt)
			result[milestoneID] = &report
			return nil
		})
	return result, err
}

func attachDismissedReports(milestones []PaymentMilestone, reports map[int64]*DismissedTransferReport) {
	for i := range milestones {
		milestones[i].DismissedReport = reports[milestones[i].ID]
	}
}
