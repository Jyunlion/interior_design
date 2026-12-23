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

type revisionTerms struct {
	included int64
	fee      int64
	taxRate  int
	billed   int64
}

func signedRevisionTerms(ctx context.Context, q queryer, caseID int64) (*revisionTerms, error) {
	var signed *revisionTerms
	err := eachRow(ctx, q, "extra revision",
		`SELECT a.extra_revision_fee, a.tax_rate, a.included_revisions,
		   (SELECT COALESCE(MAX(m.extra_revision_no), 0) FROM payment_milestones m WHERE m.case_id = a.case_id)
		 FROM design_agreements a WHERE a.case_id = ? AND a.confirmed_at IS NOT NULL ORDER BY a.version DESC LIMIT 1`, []any{caseID},
		func(row rowScanner) error {
			signed = &revisionTerms{}
			return row.Scan(&signed.fee, &signed.taxRate, &signed.included, &signed.billed)
		})
	return signed, err
}

func (terms revisionTerms) nextExtra() *ExtraRevision {
	if terms.fee <= 0 {
		return nil
	}
	number, tax := terms.billed+1, domain.Tax(terms.fee, terms.taxRate)
	return &ExtraRevision{Number: number, Name: fmt.Sprintf("超過次數的修改費（第 %d 次）", number), Amount: terms.fee + tax, Tax: tax, IncludedRevisions: terms.included}
}

func nextExtraRevision(ctx context.Context, q queryer, caseID int64) (*ExtraRevision, error) {
	terms, err := signedRevisionTerms(ctx, q, caseID)
	if err != nil || terms == nil {
		return nil, err
	}
	return terms.nextExtra(), nil
}

type ProposalRevision struct {
	Number   int64          `json:"number"`
	Included int64          `json:"included"`
	Billed   int64          `json:"billed,omitempty"`
	Extra    *ExtraRevision `json:"extra,omitempty"`
}

func (revision *ProposalRevision) forClient() *ProposalRevision {
	if revision == nil {
		return nil
	}
	return &ProposalRevision{Number: revision.Number, Included: revision.Included}
}

func (s *Store) proposalRevision(ctx context.Context, proposal Proposal) (*ProposalRevision, error) {
	if proposal.Version <= 1 {
		return nil, nil
	}
	terms, err := signedRevisionTerms(ctx, s.db, proposal.CaseID)
	if err != nil || terms == nil {
		return nil, err
	}
	revision := &ProposalRevision{Number: int64(proposal.Version) - 1, Included: terms.included}
	if revision.Number > revision.Included {
		revision.Billed, revision.Extra = terms.billed, terms.nextExtra()
	}
	return revision, nil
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
