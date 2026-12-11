package store

import (
	"context"
	"fmt"
	"strings"
	"unicode/utf8"
)

const (
	maxPhraseRunes      = 60
	maxPhraseTradeRunes = 20
	maxSiteLogPhrases   = 300
)

type SiteLogPhraseInput struct {
	Trade  string `json:"trade"`
	Phrase string `json:"phrase"`
}

type SiteLogPhrase struct {
	ID     int64  `json:"id"`
	Trade  string `json:"trade"`
	Phrase string `json:"phrase"`
}

func (input SiteLogPhraseInput) normalized() (SiteLogPhraseInput, error) {
	input.Trade = strings.TrimSpace(input.Trade)
	input.Phrase = strings.Join(strings.Fields(input.Phrase), " ")
	if input.Phrase == "" {
		return input, fmt.Errorf("%w: phrase is required", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Phrase) > maxPhraseRunes || utf8.RuneCountInString(input.Trade) > maxPhraseTradeRunes {
		return input, fmt.Errorf("%w: phrase is too long", ErrInvalid)
	}
	return input, nil
}

func (s *Store) ListSiteLogPhrases(ctx context.Context) ([]SiteLogPhrase, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT p.id, p.trade, p.phrase FROM site_log_phrases p
		 JOIN (SELECT trade, MIN(id) AS first_id FROM site_log_phrases GROUP BY trade) t ON t.trade = p.trade
		 ORDER BY t.first_id, p.id`)
	if err != nil {
		return nil, fmt.Errorf("list site log phrases: %w", err)
	}
	defer func() { _ = rows.Close() }()
	phrases := []SiteLogPhrase{}
	for rows.Next() {
		var phrase SiteLogPhrase
		if err := rows.Scan(&phrase.ID, &phrase.Trade, &phrase.Phrase); err != nil {
			return nil, fmt.Errorf("scan site log phrase: %w", err)
		}
		phrases = append(phrases, phrase)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate site log phrases: %w", err)
	}
	return phrases, nil
}

func (s *Store) CreateSiteLogPhrase(ctx context.Context, input SiteLogPhraseInput) (SiteLogPhrase, error) {
	input, err := input.normalized()
	if err != nil {
		return SiteLogPhrase{}, err
	}
	phrase := SiteLogPhrase{Trade: input.Trade, Phrase: input.Phrase}
	err = s.inTx(ctx, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx, `LOCK TABLE site_log_phrases IN SHARE ROW EXCLUSIVE MODE`); err != nil {
			return fmt.Errorf("lock site log phrases: %w", err)
		}
		var count, duplicates int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*), COUNT(*) FILTER (WHERE trade = ? AND phrase = ?) FROM site_log_phrases`,
			input.Trade, input.Phrase).Scan(&count, &duplicates); err != nil {
			return fmt.Errorf("count site log phrases: %w", err)
		}
		if duplicates > 0 {
			return fmt.Errorf("%w: phrase already exists", ErrInvalid)
		}
		if count >= maxSiteLogPhrases {
			return fmt.Errorf("%w: too many phrases", ErrInvalid)
		}
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO site_log_phrases (trade, phrase, created_at) VALUES (?, ?, ?) RETURNING id`,
			input.Trade, input.Phrase, s.timestamp()).Scan(&phrase.ID); err != nil {
			return fmt.Errorf("insert site log phrase: %w", err)
		}
		return nil
	})
	if err != nil {
		return SiteLogPhrase{}, err
	}
	return phrase, nil
}

func (s *Store) DeleteSiteLogPhrase(ctx context.Context, id int64) error {
	result, err := s.db.ExecContext(ctx, `DELETE FROM site_log_phrases WHERE id = ?`, id)
	if err != nil {
		return fmt.Errorf("delete site log phrase: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}
