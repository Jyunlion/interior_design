package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type PortfolioConsentState string

const (
	PortfolioAgreed      PortfolioConsentState = "agreed"
	PortfolioNotAsked    PortfolioConsentState = "unknown"
	PortfolioDeclined    PortfolioConsentState = "declined"
	PortfolioWithdrawn   PortfolioConsentState = "withdrawn"
	agreedInFeedback                           = "feedback"
	maxPortfolioAgreedBy                       = 40
)

var PortfolioAgreementWays = []string{"line", "in_person", "phone", "written"}

type PortfolioConsent struct {
	State PortfolioConsentState `json:"state"`
	By    string                `json:"by,omitempty"`
	On    string                `json:"on,omitempty"`
	How   string                `json:"how,omitempty"`
}

type PortfolioAgreementInput struct {
	AgreedBy  string `json:"agreedBy"`
	AgreedOn  string `json:"agreedOn"`
	AgreedHow string `json:"agreedHow"`
}

type portfolioConsentRecords struct {
	agreed      PortfolioAgreementInput
	agreedAt    *time.Time
	withdrawnAt *time.Time
	feedbackAt  *time.Time
	feedbackYes bool
	feedbackBy  string
}

func (records portfolioConsentRecords) latest() (PortfolioConsent, time.Time) {
	consent := PortfolioConsent{State: PortfolioNotAsked}
	var decided time.Time
	if records.feedbackAt != nil {
		decided = *records.feedbackAt
		consent = PortfolioConsent{State: PortfolioDeclined, On: decided.In(domain.Taipei).Format(time.DateOnly), How: agreedInFeedback}
		if records.feedbackYes {
			consent.State, consent.By = PortfolioAgreed, records.feedbackBy
		}
	}
	if records.agreedAt != nil && !records.agreedAt.Before(decided) {
		decided = *records.agreedAt
		consent = PortfolioConsent{State: PortfolioAgreed, By: records.agreed.AgreedBy, On: records.agreed.AgreedOn, How: records.agreed.AgreedHow}
	}
	if records.withdrawnAt != nil && !records.withdrawnAt.Before(decided) {
		decided = *records.withdrawnAt
		consent = PortfolioConsent{State: PortfolioWithdrawn, On: records.withdrawnAt.In(domain.Taipei).Format(time.DateOnly)}
	}
	return consent, decided
}

func (input PortfolioAgreementInput) asDraft() (PortfolioAgreementInput, error) {
	input.AgreedBy = strings.TrimSpace(input.AgreedBy)
	if tooLong(input.AgreedBy, maxPortfolioAgreedBy) || (input.AgreedHow != "" && !slices.Contains(PortfolioAgreementWays, input.AgreedHow)) {
		return input, fmt.Errorf("%w: the agreement draft cannot be kept", ErrInvalid)
	}
	if _, err := time.Parse(time.DateOnly, input.AgreedOn); err != nil && input.AgreedOn != "" {
		return input, fmt.Errorf("%w: the agreement draft has no valid day", ErrInvalid)
	}
	return input, nil
}

func keepAgreementDraft(ctx context.Context, tx *Tx, workID int64, draft PortfolioAgreementInput, now string) error {
	encoded, err := json.Marshal(draft)
	if err != nil {
		return fmt.Errorf("encode portfolio agreement draft: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE portfolio_works SET agreement_draft = ?, agreement_draft_at = ? WHERE id = ?`, string(encoded), now, workID); err != nil {
		return fmt.Errorf("keep portfolio agreement draft: %w", err)
	}
	return nil
}

func (s *Store) checkPortfolioAgreement(input PortfolioAgreementInput, consent PortfolioConsent) (PortfolioAgreementInput, error) {
	input.AgreedBy = strings.TrimSpace(input.AgreedBy)
	if input == (PortfolioAgreementInput{}) {
		if consent.State == PortfolioDeclined {
			return input, fmt.Errorf("%w: the client did not agree to publish this case", ErrWrongState)
		}
		return input, fmt.Errorf("%w: record who agreed before publishing", ErrWrongState)
	}
	if input.AgreedBy == "" || tooLong(input.AgreedBy, maxPortfolioAgreedBy) || !slices.Contains(PortfolioAgreementWays, input.AgreedHow) {
		return input, fmt.Errorf("%w: record who agreed and how", ErrInvalid)
	}
	if _, err := time.Parse(time.DateOnly, input.AgreedOn); err != nil || input.AgreedOn > s.Now().In(domain.Taipei).Format(time.DateOnly) {
		return input, fmt.Errorf("%w: the day the client agreed cannot be in the future", ErrInvalid)
	}
	if consent.State == PortfolioDeclined && input.AgreedOn < consent.On {
		return input, fmt.Errorf("%w: the client declined after this day", ErrInvalid)
	}
	return input, nil
}

const samePortfolioCase = `(id = ? OR source_case_id = (SELECT w.source_case_id FROM portfolio_works w WHERE w.id = ?))`

func (s *Store) PublishPortfolioWork(ctx context.Context, id int64, input PortfolioAgreementInput) (PortfolioWork, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockPortfolio(ctx, tx); err != nil {
			return err
		}
		work, err := portfolioWork(ctx, tx, id)
		if err != nil {
			return err
		}
		if work.Title == "" || len(work.Items) == 0 {
			return fmt.Errorf("%w: a published work needs a title and photos", ErrWrongState)
		}
		now := s.timestamp()
		if work.Consent.State != PortfolioAgreed {
			agreement, err := s.checkPortfolioAgreement(input, work.Consent)
			if err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx,
				`UPDATE portfolio_works SET agreed_by = ?, agreed_on = ?, agreed_how = ?, agreed_at = ?, withdrawn_at = NULL, agreement_draft = NULL, agreement_draft_at = NULL WHERE `+samePortfolioCase,
				agreement.AgreedBy, agreement.AgreedOn, agreement.AgreedHow, now, id, id); err != nil {
				return fmt.Errorf("record portfolio agreement: %w", err)
			}
		}
		if _, err := tx.ExecContext(ctx, `UPDATE portfolio_works SET published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?`, now, now, id); err != nil {
			return fmt.Errorf("publish portfolio work: %w", err)
		}
		return nil
	})
	if err != nil {
		return PortfolioWork{}, err
	}
	return s.GetPortfolioWork(ctx, id)
}

func (s *Store) UnpublishPortfolioWork(ctx context.Context, id int64) (PortfolioWork, error) {
	return s.changePortfolioWork(ctx, id, `UPDATE portfolio_works SET published_at = NULL, updated_at = ? WHERE id = ?`, s.timestamp(), id)
}

func (s *Store) WithdrawPortfolioConsent(ctx context.Context, id int64) (PortfolioWork, error) {
	now := s.timestamp()
	return s.changePortfolioWork(ctx, id, `UPDATE portfolio_works SET withdrawn_at = ?, agreed_at = NULL, published_at = NULL, agreement_draft = NULL, agreement_draft_at = NULL, updated_at = ? WHERE `+samePortfolioCase, now, now, id, id)
}

func (s *Store) changePortfolioWork(ctx context.Context, id int64, query string, args ...any) (PortfolioWork, error) {
	if _, err := s.db.ExecContext(ctx, query, args...); err != nil {
		return PortfolioWork{}, fmt.Errorf("change portfolio work: %w", err)
	}
	return s.GetPortfolioWork(ctx, id)
}

const feedbackDecidedAt = `CASE WHEN f.consent_finish_photos OR NOT f.consent_photos THEN f.updated_at END`

const keepFeedbackConsent = `UPDATE portfolio_works SET
	agreed_by = CASE WHEN f.consent_photos THEN '' ELSE agreed_by END,
	agreed_on = CASE WHEN f.consent_photos THEN to_char(CAST(f.updated_at AS TIMESTAMPTZ) AT TIME ZONE 'Asia/Taipei', 'YYYY-MM-DD') ELSE agreed_on END,
	agreed_how = CASE WHEN f.consent_photos THEN '` + agreedInFeedback + `' ELSE agreed_how END,
	agreed_at = CASE WHEN f.consent_photos THEN f.updated_at END,
	withdrawn_at = CASE WHEN NOT f.consent_photos THEN f.updated_at END
	FROM client_feedback f
	WHERE f.case_id = portfolio_works.source_case_id AND portfolio_works.source_case_id = ? AND (f.consent_finish_photos OR NOT f.consent_photos) AND f.updated_at > GREATEST(agreed_at, withdrawn_at, '')`
