package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type MilestoneInput struct {
	Name   string `json:"name"`
	Amount int64  `json:"amount"`
}

type PaymentMilestone struct {
	ID             int64                `json:"id"`
	CaseID         int64                `json:"caseId"`
	Position       int64                `json:"position"`
	Name           string               `json:"name"`
	Amount         int64                `json:"amount"`
	RequestedAt    *time.Time           `json:"requestedAt"`
	PaidAt         *time.Time           `json:"paidAt"`
	PaidRecordedAt *time.Time           `json:"paidRecordedAt"`
	PaidAmount     int64                `json:"paidAmount"`
	ReceiptNo      string               `json:"receiptNo"`
	Status         domain.PaymentStatus `json:"status"`
	ShareToken     string               `json:"shareToken"`
	Adjustments    []PaymentAdjustment  `json:"adjustments"`
}

type MilestoneKind string

const (
	MilestoneConstruction MilestoneKind = "construction"
	MilestoneDesign       MilestoneKind = "design"
)

func (s *Store) ListPayments(ctx context.Context, caseID int64) ([]PaymentMilestone, error) {
	return s.listMilestones(ctx, caseID, MilestoneConstruction)
}

func (s *Store) ListDesignFees(ctx context.Context, caseID int64) ([]PaymentMilestone, error) {
	return s.listMilestones(ctx, caseID, MilestoneDesign)
}

func (s *Store) listMilestones(ctx context.Context, caseID int64, kind MilestoneKind) ([]PaymentMilestone, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, case_id, position, name, amount, requested_at, paid_at, paid_amount, receipt_no, paid_recorded_at
		 FROM payment_milestones WHERE case_id = ? AND kind = ? ORDER BY position`, caseID, kind)
	if err != nil {
		return nil, fmt.Errorf("list payments: %w", err)
	}
	milestones := []PaymentMilestone{}
	for rows.Next() {
		milestone, err := scanMilestone(rows)
		if err != nil {
			_ = rows.Close()
			return nil, err
		}
		milestones = append(milestones, milestone)
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return nil, fmt.Errorf("iterate payments: %w", err)
	}
	_ = rows.Close()
	adjustments, err := listAdjustments(ctx, s.db, caseID)
	if err != nil {
		return nil, err
	}
	now := s.Now()
	for i := range milestones {
		milestones[i].Adjustments = nonNilAdjustments(adjustments[milestones[i].ID])
		milestones[i].Status = domain.StatusOfPayment(milestones[i].RequestedAt, milestones[i].PaidAt, now)
		if milestones[i].RequestedAt != nil {
			milestones[i].ShareToken = activeShareToken(ctx, s.db, SharePayment, milestones[i].ID)
		}
	}
	return milestones, nil
}

func scanMilestone(row interface{ Scan(...any) error }) (PaymentMilestone, error) {
	var milestone PaymentMilestone
	var requestedAt, paidAt, paidRecordedAt sql.NullString
	err := row.Scan(&milestone.ID, &milestone.CaseID, &milestone.Position, &milestone.Name, &milestone.Amount,
		&requestedAt, &paidAt, &milestone.PaidAmount, &milestone.ReceiptNo, &paidRecordedAt)
	if err != nil {
		return PaymentMilestone{}, notFoundIfNoRows(err)
	}
	milestone.RequestedAt = parseTime(requestedAt)
	milestone.PaidAt = parseTime(paidAt)
	milestone.PaidRecordedAt = parseTime(paidRecordedAt)
	return milestone, nil
}

func (s *Store) GetPayment(ctx context.Context, id int64) (PaymentMilestone, error) {
	row := s.db.QueryRowContext(ctx,
		`SELECT id, case_id, position, name, amount, requested_at, paid_at, paid_amount, receipt_no, paid_recorded_at FROM payment_milestones WHERE id = ?`, id)
	milestone, err := scanMilestone(row)
	if err != nil {
		return PaymentMilestone{}, err
	}
	milestone.Status = domain.StatusOfPayment(milestone.RequestedAt, milestone.PaidAt, s.Now())
	adjustments, err := listAdjustments(ctx, s.db, milestone.CaseID)
	if err != nil {
		return PaymentMilestone{}, err
	}
	milestone.Adjustments = nonNilAdjustments(adjustments[id])
	if milestone.RequestedAt != nil {
		milestone.ShareToken = activeShareToken(ctx, s.db, SharePayment, id)
	}
	return milestone, nil
}

func (s *Store) DefaultPayments(ctx context.Context, caseID int64) ([]MilestoneInput, error) {
	summary, err := s.CaseSummary(ctx, caseID)
	if err != nil {
		return nil, err
	}
	parts := domain.SplitByTemplate(summary.ContractTotal, domain.DefaultMilestones)
	inputs := make([]MilestoneInput, len(parts))
	for i, part := range parts {
		inputs[i] = MilestoneInput{Name: part.Name, Amount: part.Amount}
	}
	return inputs, nil
}

func (s *Store) ReplacePayments(ctx context.Context, caseID int64, inputs []MilestoneInput) ([]PaymentMilestone, error) {
	for i := range inputs {
		inputs[i].Name = strings.TrimSpace(inputs[i].Name)
		if inputs[i].Name == "" || inputs[i].Amount < 0 {
			return nil, fmt.Errorf("%w: milestone %d needs a name and a non-negative amount", ErrInvalid, i+1)
		}
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		var started int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM payment_milestones WHERE case_id = ? AND kind = ? AND requested_at IS NOT NULL`, caseID, MilestoneConstruction).Scan(&started); err != nil {
			return fmt.Errorf("count requested milestones: %w", err)
		}
		if started > 0 {
			return fmt.Errorf("%w: milestones cannot be replaced after billing has started", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM payment_milestones WHERE case_id = ? AND kind = ?`, caseID, MilestoneConstruction); err != nil {
			return fmt.Errorf("clear milestones: %w", err)
		}
		for position, input := range inputs {
			_, err := tx.ExecContext(ctx,
				`INSERT INTO payment_milestones (case_id, position, name, amount) VALUES (?, ?, ?, ?)`,
				caseID, position, input.Name, input.Amount)
			if err != nil {
				return fmt.Errorf("insert milestone: %w", err)
			}
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return nil, err
	}
	return s.ListPayments(ctx, caseID)
}

func (s *Store) RequestPayment(ctx context.Context, id int64) (PaymentMilestone, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		caseID, requested, paid, err := paymentState(ctx, tx, id)
		if err != nil {
			return err
		}
		if paid {
			return fmt.Errorf("%w: milestone is already paid", ErrWrongState)
		}
		now := s.timestamp()
		if !requested {
			if _, err := tx.ExecContext(ctx, `UPDATE payment_milestones SET requested_at = ? WHERE id = ?`, now, id); err != nil {
				return fmt.Errorf("request payment: %w", err)
			}
		}
		if _, err := ensureShareLink(ctx, tx, caseID, SharePayment, id, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, id)
}

func (s *Store) ReceiptLink(ctx context.Context, id int64) (PaymentMilestone, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		caseID, _, paid, err := paymentState(ctx, tx, id)
		if err != nil {
			return err
		}
		if !paid {
			return fmt.Errorf("%w: receipt link needs a recorded payment", ErrWrongState)
		}
		_, err = ensureShareLink(ctx, tx, caseID, SharePayment, id, s.timestamp())
		return err
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, id)
}

const maxReceiptNoRunes = 30

func normalizeReceiptNo(receiptNo string) (string, error) {
	receiptNo = strings.TrimSpace(receiptNo)
	if utf8.RuneCountInString(receiptNo) > maxReceiptNoRunes {
		return "", fmt.Errorf("%w: receipt number is too long", ErrInvalid)
	}
	return receiptNo, nil
}

func (s *Store) SetReceiptNo(ctx context.Context, id int64, receiptNo string) (PaymentMilestone, error) {
	receiptNo, err := normalizeReceiptNo(receiptNo)
	if err != nil {
		return PaymentMilestone{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, _, paid, err := paymentState(ctx, tx, id)
		if err != nil {
			return err
		}
		if !paid {
			return fmt.Errorf("%w: milestone is not paid yet", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE payment_milestones SET receipt_no = ? WHERE id = ?`, receiptNo, id); err != nil {
			return fmt.Errorf("set receipt number: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, id)
}

func (s *Store) MarkPaid(ctx context.Context, id int64, paidAmount int64, paidOn string, receiptNo string) (PaymentMilestone, error) {
	receiptNo, err := normalizeReceiptNo(receiptNo)
	if err != nil {
		return PaymentMilestone{}, err
	}
	paidDate, err := time.Parse(logDateLayout, paidOn)
	if err != nil {
		return PaymentMilestone{}, fmt.Errorf("%w: paid date must be YYYY-MM-DD", ErrInvalid)
	}
	if paidAmount <= 0 {
		return PaymentMilestone{}, fmt.Errorf("%w: paid amount must be positive", ErrInvalid)
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, requested, paid, err := paymentState(ctx, tx, id)
		if err != nil {
			return err
		}
		if paid {
			return fmt.Errorf("%w: milestone is already paid", ErrWrongState)
		}
		now := s.timestamp()
		requestedAt := sql.NullString{}
		if !requested {
			requestedAt = sql.NullString{String: formatTime(paidDate), Valid: true}
		}
		_, err = tx.ExecContext(ctx,
			`UPDATE payment_milestones SET paid_at = ?, paid_amount = ?, receipt_no = ?, requested_at = COALESCE(requested_at, ?), paid_recorded_at = ? WHERE id = ?`,
			formatTime(paidDate), paidAmount, receiptNo, requestedAt, now, id)
		if err != nil {
			return fmt.Errorf("mark paid: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, id)
}

func paymentState(ctx context.Context, tx *Tx, id int64) (int64, bool, bool, error) {
	var caseID int64
	var requestedAt, paidAt sql.NullString
	err := tx.QueryRowContext(ctx,
		`SELECT case_id, requested_at, paid_at FROM payment_milestones WHERE id = ?`, id).Scan(&caseID, &requestedAt, &paidAt)
	if err != nil {
		return 0, false, false, notFoundIfNoRows(err)
	}
	return caseID, requestedAt.Valid, paidAt.Valid, nil
}

func nonNilAdjustments(adjustments []PaymentAdjustment) []PaymentAdjustment {
	if adjustments == nil {
		return []PaymentAdjustment{}
	}
	return adjustments
}
