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

func saveExclusions(ctx context.Context, tx *Tx, quoteID int64, exclusions []string) error {
	if exclusions == nil {
		return nil
	}
	encoded, err := json.Marshal(exclusions)
	if err != nil {
		return fmt.Errorf("encode quote exclusions: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE quotes SET exclusions = ? WHERE id = ?`, string(encoded), quoteID); err != nil {
		return fmt.Errorf("update quote exclusions: %w", err)
	}
	return nil
}

func startingExclusions(ctx context.Context, tx *Tx, latestID sql.NullInt64, copyFromQuoteID int64) (string, error) {
	sourceID := copyFromQuoteID
	if sourceID == 0 {
		sourceID = latestID.Int64
	}
	if sourceID == 0 {
		return noExclusions, nil
	}
	var exclusions string
	if err := tx.QueryRowContext(ctx, `SELECT exclusions FROM quotes WHERE id = ?`, sourceID).Scan(&exclusions); err != nil {
		return "", fmt.Errorf("load starting exclusions: %w", err)
	}
	return exclusions, nil
}
