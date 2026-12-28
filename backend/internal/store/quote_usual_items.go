package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type QuoteUsualItems struct {
	Quotes        int                 `json:"quotes"`
	SameHouseType bool                `json:"sameHouseType"`
	Trades        []domain.UsualTrade `json:"trades"`
	Items         []domain.UsualItem  `json:"items"`
	Unneeded      []string            `json:"unneeded"`

	Exclusions []domain.PastExclusion `json:"exclusions"`
	Lessons    []domain.TradeLesson   `json:"lessons"`
}

type UnneededItemsInput struct {
	Keys     []string `json:"keys"`
	Unneeded bool     `json:"unneeded"`
}

type UnneededItems struct {
	Unneeded []string `json:"unneeded"`
}

const (
	maxComparedQuotes    = 100
	maxUnneededKeys      = 300
	maxUnneededKeyRunes  = 500
	maxUnneededKeysAdded = 20
)

func (s *Store) QuoteUsualItems(ctx context.Context, quoteID int64) (QuoteUsualItems, error) {
	var caseID int64
	var houseType, unneeded string
	err := s.db.QueryRowContext(ctx,
		`SELECT c.id, `+caseHouseType+`, c.unneeded_quote_items FROM quotes q JOIN cases c ON c.id = q.case_id `+caseHouseJoins+` WHERE q.id = ?`,
		quoteID).Scan(&caseID, &houseType, &unneeded)
	if err != nil {
		return QuoteUsualItems{}, notFoundIfNoRows(err)
	}
	usual := QuoteUsualItems{Trades: []domain.UsualTrade{}, Items: []domain.UsualItem{}}
	if usual.Unneeded, err = parseUnneededKeys(unneeded); err != nil {
		return QuoteUsualItems{}, err
	}
	var past []domain.QuotedCase
	err = s.Together(ctx,
		readInto(&past, func(ctx context.Context) ([]domain.QuotedCase, error) { return quotedCases(ctx, s.db, caseID) }),
		readInto(&usual.Lessons, func(ctx context.Context) ([]domain.TradeLesson, error) { return s.tradeLessons(ctx, caseID) }))
	if err != nil {
		return QuoteUsualItems{}, err
	}
	usual.Exclusions = domain.PastExclusionsOf(past)
	similar, sameHouseType := domain.SimilarQuotes(past, houseType)
	usual.Quotes, usual.SameHouseType = len(similar), sameHouseType
	if len(similar) < domain.UsualMinQuotes {
		return usual, nil
	}
	lines, err := linesOfQuotes(ctx, s.db, similar)
	if err != nil {
		return QuoteUsualItems{}, err
	}
	found := domain.UsualItemsOf(lines)
	usual.Trades, usual.Items = found.Trades, found.Items
	return usual, nil
}

func quotedCases(ctx context.Context, q queryer, exceptCaseID int64) ([]domain.QuotedCase, error) {
	quotes := []domain.QuotedCase{}
	err := eachRow(ctx, q, "quoted cases",
		`SELECT q.id, `+caseHouseType+`, q.exclusions, q.left_out
		 FROM (SELECT DISTINCT ON (case_id) id, case_id, exclusions, left_out, COALESCE(confirmed_at, sent_at, created_at) AS quoted_at FROM quotes
		       WHERE status IN (?, ?, ?) AND case_id <> ? ORDER BY case_id, version DESC) q
		 JOIN `+realCases+` c ON c.id = q.case_id
		 `+caseHouseJoins+`
		 ORDER BY q.quoted_at DESC, q.id DESC LIMIT ?`, []any{QuoteSent, QuoteConfirmed, QuoteSuperseded, exceptCaseID, maxComparedQuotes},
		func(row rowScanner) error {
			var quote domain.QuotedCase
			var encodedExclusions, encodedLeftOut string
			if err := row.Scan(&quote.QuoteID, &quote.HouseType, &encodedExclusions, &encodedLeftOut); err != nil {
				return err
			}
			exclusions, err := parseExclusions(encodedExclusions)
			if err != nil {
				return err
			}
			leftOut, err := parseLeftOut(encodedLeftOut)
			quote.Exclusions = domain.ExclusionsWithoutLeftOut(exclusions, leftOut)
			quotes = append(quotes, quote)
			return err
		})
	return quotes, err
}

func linesOfQuotes(ctx context.Context, q queryer, quotes []domain.QuotedCase) ([][]domain.LineItem, error) {
	ids := make([]int64, len(quotes))
	positions := map[int64]int{}
	for i, quote := range quotes {
		ids[i], positions[quote.QuoteID] = quote.QuoteID, i
	}
	lines := make([][]domain.LineItem, len(quotes))
	err := eachRow(ctx, q, "usual quote items",
		`SELECT owner_id, trade, name, unit, quantity_milli, GREATEST(unit_price, usual_price) FROM line_items WHERE owner_kind = ? AND owner_id = ANY(?) AND (selection_delta = 0 OR selection_unit_delta <> 0) ORDER BY owner_id, position`,
		[]any{ownerQuote, ids},
		func(row rowScanner) error {
			var quoteID int64
			var item domain.LineItem
			if err := row.Scan(&quoteID, &item.Trade, &item.Name, &item.Unit, &item.QuantityMilli, &item.UnitPrice); err != nil {
				return err
			}
			position := positions[quoteID]
			lines[position] = append(lines[position], item)
			return nil
		})
	return lines, err
}

func parseUnneededKeys(encoded string) ([]string, error) {
	keys := []string{}
	if err := json.Unmarshal([]byte(encoded), &keys); err != nil {
		return nil, fmt.Errorf("decode unneeded quote items: %w", err)
	}
	return keys, nil
}

func (s *Store) MarkQuoteItemsUnneeded(ctx context.Context, quoteID int64, input UnneededItemsInput) (UnneededItems, error) {
	if len(input.Keys) == 0 || len(input.Keys) > maxUnneededKeysAdded {
		return UnneededItems{}, fmt.Errorf("%w: between 1 and %d item keys are required", ErrInvalid, maxUnneededKeysAdded)
	}
	for _, key := range input.Keys {
		if strings.TrimSpace(key) == "" || tooLong(key, maxUnneededKeyRunes) {
			return UnneededItems{}, fmt.Errorf("%w: invalid item key", ErrInvalid)
		}
	}
	result := UnneededItems{}
	err := s.inTx(ctx, func(tx *Tx) error {
		caseID, status, err := quoteState(ctx, tx, quoteID)
		if err != nil {
			return err
		}
		if status != QuoteDraft {
			return fmt.Errorf("%w: only a draft quote can be edited", ErrWrongState)
		}
		var stored string
		if err := tx.QueryRowContext(ctx, `SELECT unneeded_quote_items FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&stored); err != nil {
			return fmt.Errorf("load unneeded quote items: %w", err)
		}
		keys, err := parseUnneededKeys(stored)
		if err != nil {
			return err
		}
		keys = slices.DeleteFunc(keys, func(key string) bool { return slices.Contains(input.Keys, key) })
		if input.Unneeded {
			keys = append(keys, input.Keys...)
		}
		if len(keys) > maxUnneededKeys {
			return fmt.Errorf("%w: too many unneeded items", ErrInvalid)
		}
		encoded, err := json.Marshal(keys)
		if err != nil {
			return fmt.Errorf("encode unneeded quote items: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE cases SET unneeded_quote_items = ? WHERE id = ?`, string(encoded), caseID); err != nil {
			return fmt.Errorf("save unneeded quote items: %w", err)
		}
		result.Unneeded = keys
		return nil
	})
	return result, err
}
