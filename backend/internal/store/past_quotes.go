package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type PastQuoteItem struct {
	domain.LineItem
	OldUnitPrice int64 `json:"oldUnitPrice,omitempty"`
	OneSpace     bool  `json:"oneSpace,omitempty"`
	FromChange   bool  `json:"fromChange,omitempty"`
	LoweredPrice int64 `json:"loweredPrice,omitempty"`
}

type PastQuote struct {
	AreaPing float64         `json:"areaPing"`
	QuotedAt time.Time       `json:"quotedAt"`
	Items    []PastQuoteItem `json:"items"`
}

func (s *Store) PastQuote(ctx context.Context, forCaseID int64, source QuoteCopy) (PastQuote, error) {
	var caseID int64
	var past PastQuote
	err := s.db.QueryRowContext(ctx,
		`SELECT q.case_id, c.area_ping FROM quotes q JOIN `+realCases+` c ON c.id = q.case_id WHERE q.id = ? AND q.case_id <> ?`,
		source.FromQuoteID, forCaseID).Scan(&caseID, &past.AreaPing)
	if err != nil {
		return PastQuote{}, notFoundIfNoRows(err)
	}
	scope := finalScope{quoteID: source.FromQuoteID}
	if source.WithApprovedChanges {
		scope, err = loadFinalScope(ctx, s.db, caseID, source.FromQuoteID)
	} else {
		scope.items, err = loadItems(ctx, s.db, ownerQuote, source.FromQuoteID)
	}
	if err != nil {
		return PastQuote{}, err
	}
	var quotedAt string
	if err := s.db.QueryRowContext(ctx, `SELECT COALESCE(sent_at, created_at) FROM quotes WHERE id = ?`, scope.quoteID).Scan(&quotedAt); err != nil {
		return PastQuote{}, fmt.Errorf("past quote date: %w", err)
	}
	past.QuotedAt = mustParseTime(quotedAt)
	prices, err := catalogPricesOf(ctx, s.db, scope.items)
	if err != nil {
		return PastQuote{}, err
	}
	past.Items = reusableItems(scope, prices, past.QuotedAt)
	return past, nil
}

func (scope finalScope) addedByChange(item domain.LineItem) bool {
	return scope.quoted != nil && !slices.ContainsFunc(scope.quoted, func(quoted domain.LineItem) bool {
		return quoted.Trade == item.Trade && quoted.Name == item.Name && quoted.Unit == item.Unit
	})
}

func reusableItems(scope finalScope, prices map[catalogKey]catalogPrice, quotedAt time.Time) []PastQuoteItem {
	reusable := []PastQuoteItem{}
	positions := map[PastQuoteItem]int{}
	for _, item := range scope.items {
		if item.QuantityMilli <= 0 {
			continue
		}
		oldPrice, loweredPrice := int64(0), int64(0)
		if item.IsLowered() {
			loweredPrice = item.UnitPrice
		}
		known, found := prices[catalogKeyOf(item)]
		item = item.AtUsualPrice()
		if found && known.price > 0 && known.updatedAt.After(quotedAt) {
			if known.price != item.UnitPrice && loweredPrice == 0 {
				oldPrice = item.UnitPrice
			}
			item = known.applyTo(item)
		}
		if item.SelectionID != 0 {
			item.BrandModel = ""
		}
		oneSpace, quantity := item.Space != "", item.QuantityMilli
		item = item.WithoutListSource()
		item.Note, item.Space, item.SelectionID, item.QuantityMilli = "", "", 0, 0
		same := PastQuoteItem{LineItem: item, OldUnitPrice: oldPrice, FromChange: scope.addedByChange(item), LoweredPrice: loweredPrice}
		if at, seen := positions[same]; seen {
			reusable[at].QuantityMilli += quantity
			reusable[at].OneSpace = false
			continue
		}
		positions[same] = len(reusable)
		same.QuantityMilli, same.OneSpace = quantity, oneSpace
		reusable = append(reusable, same)
	}
	return reusable
}

func (s *Store) rankQuoteSources(ctx context.Context, forCaseID int64, sources []QuoteSource) error {
	if len(sources) == 0 {
		return nil
	}
	ids := make([]int64, 0, len(sources)+1)
	for _, source := range sources {
		ids = append(ids, source.CaseID)
	}
	shapes := map[int64]domain.CaseShape{}
	err := eachRow(ctx, s.db, "case shapes",
		`SELECT c.id, c.area_ping, `+caseHouseType+`,
		   COALESCE((SELECT jsonb_agg(line->>'name') FROM case_estimates ce, jsonb_array_elements(ce.lines::jsonb) line
		     WHERE ce.id = (SELECT id FROM case_estimates WHERE case_id = c.id AND c.id = ? ORDER BY version DESC LIMIT 1) AND (line->>'included')::boolean), '[]')
		 FROM cases c `+caseHouseJoins+` WHERE c.id = ANY(?)`, []any{forCaseID, append(ids, forCaseID)},
		func(row rowScanner) error {
			var id int64
			var shape domain.CaseShape
			var estimated []byte
			if err := row.Scan(&id, &shape.AreaPing, &shape.HouseType, &estimated); err != nil {
				return err
			}
			if err := json.Unmarshal(estimated, &shape.Trades); err != nil {
				return fmt.Errorf("decode estimated trades: %w", err)
			}
			shapes[id] = shape
			return nil
		})
	if err != nil {
		return err
	}
	target := shapes[forCaseID]
	trades := map[int64][]string{}
	if len(target.Trades) > 0 {
		if trades, err = s.quotedTrades(ctx, sources); err != nil {
			return err
		}
	}
	past := make([]domain.CaseShape, len(sources))
	for i, source := range sources {
		past[i] = shapes[source.CaseID]
		past[i].Trades = trades[source.QuoteID]
		sources[i].HouseType = IntakeHouseType(past[i].HouseType)
	}
	for i, rank := range domain.RankBySimilarity(target, past) {
		sources[i].Rank = rank
	}
	return nil
}

func (s *Store) quotedTrades(ctx context.Context, sources []QuoteSource) (map[int64][]string, error) {
	ids := make([]int64, len(sources))
	for i, source := range sources {
		ids[i] = source.QuoteID
	}
	trades := map[int64][]string{}
	err := eachRow(ctx, s.db, "quoted trades", `SELECT DISTINCT owner_id, trade FROM line_items WHERE owner_kind = ? AND owner_id = ANY(?)`, []any{ownerQuote, ids},
		func(row rowScanner) error {
			var quoteID int64
			var trade string
			if err := row.Scan(&quoteID, &trade); err != nil {
				return err
			}
			trades[quoteID] = append(trades[quoteID], trade)
			return nil
		})
	return trades, err
}
