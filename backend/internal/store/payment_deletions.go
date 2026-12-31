package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

const maxPaymentDeleteReasonRunes = 100

type PaymentRecordDeleteInput struct {
	Reason string `json:"reason"`
}

type DeletedPayment struct {
	ID           int64         `json:"id"`
	PaidOn       string        `json:"paidOn"`
	Amount       int64         `json:"amount"`
	ReceiptNo    string        `json:"receiptNo"`
	Method       PaymentMethod `json:"method"`
	AccountLast5 string        `json:"accountLast5,omitempty"`
	Reason       string        `json:"reason"`
	DeletedAt    time.Time     `json:"deletedAt"`
}

type paymentRow struct {
	milestoneID  int64
	paidAt       string
	amount       int64
	receiptNo    string
	method       PaymentMethod
	accountLast5 string
	recordedAt   string
}

func (s *Store) DeletePaymentRecord(ctx context.Context, paymentID int64, input PaymentRecordDeleteInput) (PaymentMilestone, error) {
	reason := strings.TrimSpace(input.Reason)
	if utf8.RuneCountInString(reason) > maxPaymentDeleteReasonRunes {
		return PaymentMilestone{}, fmt.Errorf("%w: delete reason is too long", ErrInvalid)
	}
	var milestoneID int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT milestone_id FROM milestone_payments WHERE id = ?`, paymentID).Scan(&milestoneID); err != nil {
			return notFoundIfNoRows(err)
		}
		if err := lockDesignFeesBeside(ctx, tx, milestoneID); err != nil {
			return err
		}
		progress, err := lockPaymentProgress(ctx, tx, milestoneID)
		if err != nil {
			return err
		}
		payment, err := lockPaymentRow(ctx, tx, paymentID)
		if err != nil {
			return err
		}
		if err := ensureNotInConfirmedSettlement(ctx, tx, progress.caseID, payment.recordedAt); err != nil {
			return err
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO deleted_milestone_payments (milestone_id, payment_id, paid_at, amount, receipt_no, method, account_last5, recorded_at, reason, deleted_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			milestoneID, paymentID, payment.paidAt, payment.amount, payment.receiptNo, payment.method, payment.accountLast5, payment.recordedAt, reason, now); err != nil {
			return fmt.Errorf("keep deleted payment: %w", err)
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE payment_transfer_reports SET resolution = '', resolved_at = NULL, payment_id = NULL WHERE payment_id = ?`, paymentID); err != nil {
			return fmt.Errorf("reopen transfer report: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM milestone_payments WHERE id = ?`, paymentID); err != nil {
			return fmt.Errorf("delete payment: %w", err)
		}
		if err := recomputeMilestonePaid(ctx, tx, milestoneID, progress.amount, progress.paidAmount-payment.amount); err != nil {
			return err
		}
		if err := trimToSignedAgreement(ctx, tx, milestoneID, progress.caseID, now, milestoneID); err != nil {
			return err
		}
		return touchCase(ctx, tx, progress.caseID, now)
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, milestoneID)
}

func lockPaymentRow(ctx context.Context, tx *Tx, paymentID int64) (paymentRow, error) {
	var row paymentRow
	err := tx.QueryRowContext(ctx,
		`SELECT milestone_id, paid_at, amount, receipt_no, method, account_last5, recorded_at FROM milestone_payments WHERE id = ? FOR UPDATE`, paymentID).
		Scan(&row.milestoneID, &row.paidAt, &row.amount, &row.receiptNo, &row.method, &row.accountLast5, &row.recordedAt)
	if err != nil {
		return paymentRow{}, notFoundIfNoRows(err)
	}
	return row, nil
}

func ensureNotInConfirmedSettlement(ctx context.Context, tx *Tx, caseID int64, recordedAt string) error {
	var included bool
	err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM settlements WHERE case_id = ? AND confirmed_at IS NOT NULL AND confirmed_at >= ?)`, caseID, recordedAt).Scan(&included)
	if err != nil {
		return fmt.Errorf("check confirmed settlement: %w", err)
	}
	if included {
		return fmt.Errorf("%w: payment is part of a confirmed settlement", ErrWrongState)
	}
	return nil
}

func recomputeMilestonePaid(ctx context.Context, tx *Tx, milestoneID, amount, paidAmount int64) error {
	var lastPaidAt, lastRecordedAt sql.NullString
	var lastReceiptNo string
	err := tx.QueryRowContext(ctx,
		`SELECT MAX(paid_at), MAX(recorded_at),
		   COALESCE((SELECT receipt_no FROM milestone_payments WHERE milestone_id = ? ORDER BY paid_at DESC, id DESC LIMIT 1), '')
		 FROM milestone_payments WHERE milestone_id = ?`, milestoneID, milestoneID).Scan(&lastPaidAt, &lastRecordedAt, &lastReceiptNo)
	if err != nil {
		return fmt.Errorf("remaining payments: %w", err)
	}
	if paidAmount >= amount {
		_, err = tx.ExecContext(ctx,
			`UPDATE payment_milestones SET paid_amount = ?, paid_at = ?, receipt_no = ?, paid_recorded_at = ?, waived_amount = 0 WHERE id = ?`,
			paidAmount, lastPaidAt, lastReceiptNo, lastRecordedAt, milestoneID)
	} else {
		_, err = tx.ExecContext(ctx,
			`UPDATE payment_milestones SET paid_amount = ?, paid_at = NULL, receipt_no = ?, paid_recorded_at = ?, waived_amount = 0 WHERE id = ?`,
			paidAmount, lastReceiptNo, lastRecordedAt, milestoneID)
	}
	if err != nil {
		return fmt.Errorf("update milestone after delete: %w", err)
	}
	return nil
}

func keepDeletedPayments(ctx context.Context, tx *Tx, caseID int64, newIDs []int64) error {
	if len(newIDs) == 0 {
		var kept bool
		if err := tx.QueryRowContext(ctx,
			`SELECT EXISTS (SELECT 1 FROM deleted_milestone_payments d JOIN payment_milestones m ON m.id = d.milestone_id WHERE m.case_id = ? AND m.kind = ?)`,
			caseID, MilestoneConstruction).Scan(&kept); err != nil {
			return fmt.Errorf("find deleted payments: %w", err)
		}
		if kept {
			return fmt.Errorf("%w: deleted payments need an installment to stay on", ErrWrongState)
		}
		return nil
	}
	tx.later(`UPDATE deleted_milestone_payments d SET milestone_id = COALESCE(same.id, ?),
		   reason = CASE WHEN same.id IS NULL THEN '（原「' || m.name || '」）' || d.reason ELSE d.reason END
		 FROM payment_milestones m LEFT JOIN LATERAL (SELECT n.id FROM payment_milestones n WHERE n.id = ANY(?) AND n.name = m.name ORDER BY n.position LIMIT 1) same ON TRUE
		 WHERE d.milestone_id = m.id AND m.case_id = ? AND m.kind = ? AND m.id <> ALL(?)`, newIDs[len(newIDs)-1], newIDs, caseID, MilestoneConstruction, newIDs)
	return nil
}

func (s *Store) DeletedPayments(ctx context.Context, caseID int64) (map[int64][]DeletedPayment, error) {
	result := map[int64][]DeletedPayment{}
	err := eachRow(ctx, s.db, "deleted payments",
		`SELECT d.milestone_id, d.id, d.paid_at, d.amount, d.receipt_no, d.method, d.account_last5, d.reason, d.deleted_at
		 FROM deleted_milestone_payments d JOIN payment_milestones m ON m.id = d.milestone_id
		 WHERE m.case_id = ? ORDER BY d.deleted_at, d.id`, []any{caseID},
		func(row rowScanner) error {
			var milestoneID int64
			var payment DeletedPayment
			var paidAt, deletedAt sql.NullString
			if err := row.Scan(&milestoneID, &payment.ID, &paidAt, &payment.Amount, &payment.ReceiptNo, &payment.Method, &payment.AccountLast5, &payment.Reason, &deletedAt); err != nil {
				return err
			}
			payment.PaidOn = taipeiDate(parseTime(paidAt))
			if deleted := parseTime(deletedAt); deleted != nil {
				payment.DeletedAt = *deleted
			}
			result[milestoneID] = append(result[milestoneID], payment)
			return nil
		})
	return result, err
}

func WithDeletedPayments(milestones []PaymentMilestone, deleted map[int64][]DeletedPayment) []PaymentMilestone {
	for i := range milestones {
		milestones[i].DeletedPayments = deleted[milestones[i].ID]
	}
	return milestones
}
