package store

import (
	"context"
	"fmt"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type SignedDesignFee struct {
	AgreementID int64 `json:"agreementId"`
	Version     int   `json:"version"`
	Total       int64 `json:"total"`
	Unpaid      int64 `json:"unpaid"`
	Credit      int64 `json:"credit"`
}

func (content designAgreementContent) creditTerms() domain.DesignCreditTerms {
	return domain.DesignCreditTerms{Mode: content.CreditMode, Percent: content.CreditPercent, Amount: content.CreditAmount}
}

func normalizedDesignCredit(terms domain.DesignCreditTerms) (domain.DesignCreditTerms, error) {
	if !inRange(terms.Percent, 100) || !inRange(terms.Amount, maxDesignLumpSum) {
		return terms, fmt.Errorf("%w: design fee deduction is out of range", ErrInvalid)
	}
	switch terms.Mode {
	case domain.DesignCreditNone, "":
		return domain.DesignCreditTerms{Mode: domain.DesignCreditNone}, nil
	case domain.DesignCreditPercent:
		return domain.DesignCreditTerms{Mode: terms.Mode, Percent: terms.Percent}, nil
	case domain.DesignCreditAmount:
		return domain.DesignCreditTerms{Mode: terms.Mode, Amount: terms.Amount}, nil
	default:
		return terms, fmt.Errorf("%w: unknown design fee deduction mode", ErrInvalid)
	}
}

func (agreement DesignAgreement) checkCredit() error {
	if agreement.CreditMode == domain.DesignCreditNone {
		return nil
	}
	if agreement.Credit <= 0 {
		return fmt.Errorf("%w: design fee deduction must be positive", ErrInvalid)
	}
	if agreement.Credit > agreement.Fee {
		return fmt.Errorf("%w: design fee deduction cannot exceed the fee", ErrInvalid)
	}
	return nil
}

func signedDesignFee(ctx context.Context, q queryer, caseID int64) (*SignedDesignFee, error) {
	var signed *SignedDesignFee
	err := eachRow(ctx, q, "signed design fee",
		`SELECT a.id, a.version, a.total, a.credit,
		   COALESCE((SELECT SUM(GREATEST(m.amount - m.paid_amount - m.waived_amount, 0)) FROM payment_milestones m WHERE m.case_id = a.case_id AND m.design_agreement_id IS NOT NULL), 0)
		 FROM design_agreements a WHERE a.case_id = ? AND a.confirmed_at IS NOT NULL ORDER BY a.version DESC LIMIT 1`, []any{caseID},
		func(row rowScanner) error {
			signed = &SignedDesignFee{}
			return row.Scan(&signed.AgreementID, &signed.Version, &signed.Total, &signed.Credit, &signed.Unpaid)
		})
	return signed, err
}

func lockAgreedDesignCredit(ctx context.Context, tx *Tx, caseID int64) (int64, error) {
	if _, err := tx.ExecContext(ctx, `SELECT id FROM design_agreements WHERE case_id = ? ORDER BY id FOR SHARE`, caseID); err != nil {
		return 0, fmt.Errorf("lock design agreements: %w", err)
	}
	signed, err := signedDesignFee(ctx, tx, caseID)
	if err != nil || signed == nil {
		return 0, err
	}
	return signed.Credit, nil
}

type quoteCredit struct {
	applied bool
	agreed  int64
}

func quoteDesignCredit(ctx context.Context, tx *Tx, caseID int64, wanted bool) (quoteCredit, error) {
	if !wanted {
		return quoteCredit{}, nil
	}
	agreed, err := lockAgreedDesignCredit(ctx, tx, caseID)
	return quoteCredit{applied: agreed > 0, agreed: agreed}, err
}

func startingDesignCredit(ctx context.Context, tx *Tx, caseID, latestID int64) (quoteCredit, error) {
	if latestID == 0 {
		return quoteCredit{}, nil
	}
	var applied bool
	if err := tx.QueryRowContext(ctx, `SELECT design_credit_applied FROM quotes WHERE id = ?`, latestID).Scan(&applied); err != nil {
		return quoteCredit{}, fmt.Errorf("load starting design credit: %w", err)
	}
	return quoteDesignCredit(ctx, tx, caseID, applied)
}

func (quote Quote) designCreditStale(agreed int64) bool {
	return quote.DesignCreditApplied && quote.DesignCredit != domain.UsableDesignCredit(agreed, quote.Subtotal-quote.Discount)
}

const quoteCreditOutdated = `(q.design_credit_applied AND EXISTS (SELECT 1 FROM design_agreements signed WHERE signed.case_id = q.case_id AND signed.confirmed_at IS NOT NULL
	AND NOT EXISTS (SELECT 1 FROM design_agreements later WHERE later.case_id = signed.case_id AND later.confirmed_at IS NOT NULL AND later.version > signed.version)
	AND q.design_credit <> GREATEST(LEAST(signed.credit, q.total + q.design_credit - q.tax), 0)))`

func ensureDesignCreditCurrent(ctx context.Context, tx *Tx, quoteID int64) error {
	quote, err := scanQuote(tx.QueryRowContext(ctx, `SELECT `+quoteColumns+` FROM quotes WHERE id = ?`, quoteID))
	if err != nil {
		return notFoundIfNoRows(err)
	}
	if !quote.DesignCreditApplied {
		return nil
	}
	agreed, err := lockAgreedDesignCredit(ctx, tx, quote.CaseID)
	if err != nil {
		return err
	}
	if quote.designCreditStale(agreed) {
		return fmt.Errorf("%w: the agreed design fee deduction has changed", ErrWrongState)
	}
	return nil
}
