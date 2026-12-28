package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const noExclusions = "[]"

func parseExclusions(encoded string) ([]string, error) {
	exclusions := []string{}
	if err := json.Unmarshal([]byte(encoded), &exclusions); err != nil {
		return nil, fmt.Errorf("decode quote exclusions: %w", err)
	}
	return exclusions, nil
}

func checkedExclusions(lines []string) ([]string, error) {
	if lines == nil {
		return nil, nil
	}
	exclusions := domain.NormalizeExclusions(lines)
	if len(exclusions) > domain.MaxQuoteExclusions {
		return nil, fmt.Errorf("%w: too many exclusions", ErrInvalid)
	}
	if slices.ContainsFunc(exclusions, func(line string) bool { return tooLong(line, domain.MaxQuoteExclusionLength) }) {
		return nil, fmt.Errorf("%w: an exclusion is too long", ErrInvalid)
	}
	return exclusions, nil
}

type quoteWording struct {
	exclusions string
	leftOut    string
}

func (stored quoteWording) decoded() ([]string, []domain.LeftOutItem, error) {
	exclusions, err := parseExclusions(stored.exclusions)
	if err != nil {
		return nil, nil, err
	}
	leftOut, err := parseLeftOut(stored.leftOut)
	return exclusions, leftOut, err
}

func saveExclusions(tx *Tx, quoteID int64, stored quoteWording, update QuoteUpdate) error {
	exclusions, leftOut, err := stored.decoded()
	if err != nil {
		return err
	}
	if update.LeftOut != nil {
		leftOut = update.LeftOut
	}
	if update.Exclusions != nil {
		exclusions = update.Exclusions
		encoded, err := json.Marshal(exclusions)
		if err != nil {
			return fmt.Errorf("encode quote exclusions: %w", err)
		}
		tx.later(`UPDATE quotes SET exclusions = ? WHERE id = ?`, string(encoded), quoteID)
	}
	if len(leftOut) == 0 && stored.leftOut == noExclusions {
		return nil
	}
	return saveLeftOut(tx, quoteID, domain.SettleLeftOut(leftOut, exclusions, update.Items))
}

func storedWording(ctx context.Context, tx *Tx, quoteID int64) (quoteWording, error) {
	var stored quoteWording
	if err := tx.QueryRowContext(ctx, `SELECT exclusions, left_out FROM quotes WHERE id = ?`, quoteID).Scan(&stored.exclusions, &stored.leftOut); err != nil {
		return quoteWording{}, fmt.Errorf("load quote exclusions: %w", err)
	}
	return stored, nil
}

func startingExclusions(ctx context.Context, tx *Tx, latestID sql.NullInt64, copyFromQuoteID int64) (quoteWording, error) {
	switch {
	case copyFromQuoteID != 0:
		return copiedExclusions(ctx, tx, copyFromQuoteID)
	case latestID.Valid:
		return storedWording(ctx, tx, latestID.Int64)
	default:
		return quoteWording{noExclusions, noExclusions}, nil
	}
}

func copiedExclusions(ctx context.Context, tx *Tx, quoteID int64) (quoteWording, error) {
	stored, err := storedWording(ctx, tx, quoteID)
	if err != nil {
		return quoteWording{}, err
	}
	exclusions, leftOut, err := stored.decoded()
	if err != nil {
		return quoteWording{}, err
	}
	encoded, err := json.Marshal(domain.ExclusionsWithoutLeftOut(exclusions, leftOut))
	if err != nil {
		return quoteWording{}, fmt.Errorf("encode copied exclusions: %w", err)
	}
	return quoteWording{string(encoded), noExclusions}, nil
}
