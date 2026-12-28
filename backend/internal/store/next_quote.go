package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type NextQuoteTerms struct {
	Terms string              `json:"terms"`
	From  *NextQuoteTermsFrom `json:"from,omitempty"`
}

type NextQuoteTermsFrom struct {
	QuoteID  int64       `json:"quoteId"`
	CaseID   int64       `json:"caseId"`
	CaseName string      `json:"caseName"`
	Version  int64       `json:"version"`
	Status   QuoteStatus `json:"status"`
}

func (s *Store) NextQuoteTerms(ctx context.Context) (NextQuoteTerms, error) {
	next, err := newCaseTerms(ctx, s.db)
	if err != nil {
		return NextQuoteTerms{}, err
	}
	days, err := quoteValidDays(ctx, s.db)
	if err != nil {
		return NextQuoteTerms{}, err
	}
	next.Terms = domain.WithQuoteValidDays(next.Terms, days)
	return next, nil
}

func newCaseTerms(ctx context.Context, db studioRows) (NextQuoteTerms, error) {
	var terms string
	var from NextQuoteTermsFrom
	err := db.QueryRowContext(ctx,
		`SELECT q.terms, q.id, q.case_id, c.name, q.version, q.status FROM quotes q JOIN cases c ON c.id = q.case_id
		 WHERE q.terms <> '' AND NOT c.is_sample ORDER BY q.created_at DESC, q.id DESC LIMIT 1`).
		Scan(&terms, &from.QuoteID, &from.CaseID, &from.CaseName, &from.Version, &from.Status)
	if errors.Is(err, sql.ErrNoRows) {
		return NextQuoteTerms{Terms: domain.DefaultQuoteTerms}, nil
	}
	if err != nil {
		return NextQuoteTerms{}, fmt.Errorf("latest quote terms: %w", err)
	}
	return NextQuoteTerms{Terms: terms, From: &from}, nil
}
