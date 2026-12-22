package store

import (
	"context"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxQuoteValidDaysAway = 365
	QuoteExpiringSoonDays = 3
)

type ValidUntilInput struct {
	ValidUntil string `json:"validUntil"`
}

func (quote Quote) ExpiredOn(today string) bool {
	return quote.Status == QuoteSent && quote.ValidUntil != "" && quote.ValidUntil < today
}

func (s *Store) daysFromToday(days int) string {
	return s.Now().In(domain.Taipei).AddDate(0, 0, days).Format(time.DateOnly)
}

func (s *Store) ensureQuoteValid(ctx context.Context, tx *Tx, id int64) error {
	var validUntil string
	if err := tx.QueryRowContext(ctx, `SELECT valid_until FROM quotes WHERE id = ?`, id).Scan(&validUntil); err != nil {
		return fmt.Errorf("read quote valid until: %w", err)
	}
	if validUntil != "" && validUntil < s.today() {
		return fmt.Errorf("%w: quote has expired", ErrWrongState)
	}
	return nil
}

func checkValidUntilFormat(validUntil string) error {
	if _, err := time.Parse(time.DateOnly, validUntil); err != nil {
		return fmt.Errorf("%w: valid until must be YYYY-MM-DD", ErrInvalid)
	}
	return nil
}

func (s *Store) checkValidUntil(validUntil string) error {
	if err := checkValidUntilFormat(validUntil); err != nil {
		return err
	}
	if validUntil < s.today() {
		return fmt.Errorf("%w: valid until is in the past", ErrInvalid)
	}
	if validUntil > s.daysFromToday(maxQuoteValidDaysAway) {
		return fmt.Errorf("%w: valid until is too far away", ErrInvalid)
	}
	return nil
}

func (s *Store) SetQuoteValidUntil(ctx context.Context, id int64, input ValidUntilInput) (Quote, error) {
	if err := s.checkValidUntil(input.ValidUntil); err != nil {
		return Quote{}, err
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		caseID, status, err := quoteState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != QuoteSent {
			return fmt.Errorf("%w: only a sent quote has a valid-until date", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE quotes SET valid_until = ? WHERE id = ?`, input.ValidUntil, id); err != nil {
			return fmt.Errorf("update quote valid until: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return Quote{}, err
	}
	return s.loadQuote(ctx, id)
}
