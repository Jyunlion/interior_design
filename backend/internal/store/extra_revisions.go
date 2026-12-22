package store

import (
	"context"
	"fmt"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const maxExtraRevisions = 30

type ExtraRevisionInput struct {
	Number int64 `json:"number"`
}

type ExtraRevision struct {
	Number            int64  `json:"number"`
	Name              string `json:"name"`
	Amount            int64  `json:"amount"`
	Tax               int64  `json:"tax"`
	IncludedRevisions int64  `json:"includedRevisions"`
}

func nextExtraRevision(ctx context.Context, q queryer, caseID int64) (*ExtraRevision, error) {
	var next *ExtraRevision
	err := eachRow(ctx, q, "extra revision",
		`SELECT a.extra_revision_fee, a.tax_rate, a.included_revisions,
		   (SELECT COALESCE(MAX(m.extra_revision_no), 0) + 1 FROM payment_milestones m WHERE m.case_id = a.case_id)
		 FROM design_agreements a WHERE a.case_id = ? AND a.confirmed_at IS NOT NULL ORDER BY a.version DESC LIMIT 1`, []any{caseID},
		func(row rowScanner) error {
			var fee, included, number int64
			var taxRate int
			if err := row.Scan(&fee, &taxRate, &included, &number); err != nil || fee <= 0 {
				return err
			}
			tax := domain.Tax(fee, taxRate)
			next = &ExtraRevision{Number: number, Name: fmt.Sprintf("超過次數的修改費（第 %d 次）", number), Amount: fee + tax, Tax: tax, IncludedRevisions: included}
			return nil
		})
	return next, err
}

func (s *Store) NextExtraRevision(ctx context.Context, caseID int64) (*ExtraRevision, error) {
	return nextExtraRevision(ctx, s.db, caseID)
}

func (s *Store) AddExtraRevision(ctx context.Context, caseID int64, input ExtraRevisionInput) (PaymentMilestone, error) {
	var id int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		next, err := nextExtraRevision(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if next == nil {
			return fmt.Errorf("%w: no agreed price for extra revisions", ErrWrongState)
		}
		if input.Number != next.Number {
			return fmt.Errorf("%w: this extra revision is already billed", ErrWrongState)
		}
		if next.Number > maxExtraRevisions {
			return fmt.Errorf("%w: too many extra revisions", ErrInvalid)
		}
		if id, err = insertDesignFee(ctx, tx, caseID, MilestoneInput{Name: next.Name, Amount: next.Amount}, next.Number); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return PaymentMilestone{}, err
	}
	return s.GetPayment(ctx, id)
}
