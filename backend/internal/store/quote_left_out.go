package store

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxLeftOutItems     = 300
	maxLeftOutNameRunes = 500
)

func parseLeftOut(encoded string) ([]domain.LeftOutItem, error) {
	items := []domain.LeftOutItem{}
	if err := json.Unmarshal([]byte(encoded), &items); err != nil {
		return nil, fmt.Errorf("decode items left out of the quote: %w", err)
	}
	return items, nil
}

func checkedLeftOut(items []domain.LeftOutItem) ([]domain.LeftOutItem, error) {
	if items == nil {
		return nil, nil
	}
	if len(items) > maxLeftOutItems {
		return nil, fmt.Errorf("%w: too many items left out", ErrInvalid)
	}
	checked := slices.Clone(items)
	for i := range checked {
		item := &checked[i]
		item.Trade, item.Name, item.Space = strings.TrimSpace(item.Trade), strings.TrimSpace(item.Name), domain.ItemSpace(item.Space)
		item.Line = strings.Join(strings.Fields(item.Line), " ")
		tooWordy := tooLong(item.Trade, maxLeftOutNameRunes) || tooLong(item.Name, maxLeftOutNameRunes) || tooLong(item.Space, maxListSpaceRunes) || tooLong(item.Line, domain.MaxQuoteExclusionLength)
		knownHow := item.How == domain.LeftOutLater || item.How == domain.LeftOutDrop
		if item.Name == "" || tooWordy || !knownHow || item.Left < 0 || item.Left > maxLeftOutItems {
			return nil, fmt.Errorf("%w: left out item %d is invalid", ErrInvalid, i+1)
		}
	}
	return checked, nil
}

func saveLeftOut(tx *Tx, quoteID int64, items []domain.LeftOutItem) error {
	encoded, err := json.Marshal(items)
	if err != nil {
		return fmt.Errorf("encode items left out of the quote: %w", err)
	}
	tx.later(`UPDATE quotes SET left_out = ? WHERE id = ?`, string(encoded), quoteID)
	return nil
}

func confirmLeftOut(tx *Tx, quoteID int64) {
	tx.later(`UPDATE quotes SET left_out = (SELECT jsonb_agg(item || '{"pending":false}' ORDER BY place) FROM jsonb_array_elements(CAST(left_out AS jsonb)) WITH ORDINALITY AS listed(item, place))
		WHERE id = ? AND left_out <> '[]'`, quoteID)
}
