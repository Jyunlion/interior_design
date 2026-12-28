package store

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type PriceCheckItem struct {
	ID    int64 `json:"id"`
	Price int64 `json:"price"`
	Cost  int64 `json:"cost"`
}

type PriceCheckInput struct {
	Items []PriceCheckItem `json:"items"`
}

type OpenQuotePrices struct {
	QuoteID  int64                 `json:"quoteId"`
	CaseID   int64                 `json:"caseId"`
	CaseName string                `json:"caseName"`
	Version  int64                 `json:"version"`
	Status   QuoteStatus           `json:"status"`
	TaxRate  int                   `json:"taxRate"`
	Margin   domain.QuoteMargin    `json:"margin"`
	Lines    []domain.RepricedLine `json:"lines"`
}

type openQuote struct {
	OpenQuotePrices
	discount int64
}

type SignedQuotePrices struct {
	CaseID      int64  `json:"caseId"`
	CaseName    string `json:"caseName"`
	Revenue     int64  `json:"revenue"`
	Profit      int64  `json:"profit"`
	ProfitAfter int64  `json:"profitAfter"`
	AtMost      bool   `json:"atMost"`
}

type PriceCheck struct {
	TargetPercent int                  `json:"targetPercent"`
	Items         []CatalogPriceChange `json:"items"`
	Open          []OpenQuotePrices    `json:"open"`
	Signed        []SignedQuotePrices  `json:"signed"`
}

func (s *Store) CheckCatalogPrices(ctx context.Context, input PriceCheckInput) (PriceCheck, error) {
	var catalog []CatalogPriceChange
	var open []openQuote
	var items map[int64][]domain.LineItem
	var signed []caseCosts
	var studio Studio
	err := s.Together(ctx,
		readInto(&catalog, func(ctx context.Context) ([]CatalogPriceChange, error) { return loadCatalogPrices(ctx, s.db, "") }),
		readInto(&open, s.openQuotes),
		readInto(&items, s.openQuoteItems),
		readInto(&signed, func(ctx context.Context) ([]caseCosts, error) {
			return s.listCaseCosts(ctx, `NOT c.is_sample AND c.archived_at IS NULL AND c.accepted_at IS NULL AND EXISTS (SELECT 1 FROM quotes signed WHERE signed.case_id = c.id AND signed.status = ?)`, QuoteConfirmed)
		}),
		readInto(&studio, s.GetStudio))
	if err != nil {
		return PriceCheck{}, err
	}
	check := PriceCheck{TargetPercent: studio.TargetMarginPercent, Open: []OpenQuotePrices{}, Signed: []SignedQuotePrices{}}
	var rises domain.PriceRises
	rises, check.Items = priceRisesOf(catalog, input.Items)
	for _, quote := range open {
		lines := items[quote.QuoteID]
		quote.Lines = rises.RepricedLines(lines)
		if len(quote.Lines) > 0 {
			quote.Margin = domain.QuoteMarginOf(lines, quote.discount)
			check.Open = append(check.Open, quote.OpenQuotePrices)
		}
	}
	for _, costs := range signed {
		if impact, affected := signedImpact(costs, rises); affected {
			check.Signed = append(check.Signed, impact)
		}
	}
	return check, nil
}

func priceRisesOf(catalog []CatalogPriceChange, before []PriceCheckItem) (domain.PriceRises, []CatalogPriceChange) {
	old := make(map[int64]PriceCheckItem, len(before))
	for _, item := range before {
		old[item.ID] = item
	}
	rises, changed := domain.NewPriceRises(), []CatalogPriceChange{}
	for _, item := range catalog {
		key := domain.CostKeyOf(item.Trade, item.Name, item.Unit, item.BrandModel)
		rises.List(key)
		known, asked := old[item.ID]
		if !asked || (known.Price == item.OldPrice && known.Cost == item.OldCost) {
			continue
		}
		item.OldPrice, item.NewPrice, item.OldCost, item.NewCost = known.Price, item.OldPrice, known.Cost, item.OldCost
		rises.Move(key, domain.PriceRise{Old: domain.CatalogPrices{Price: item.OldPrice, Cost: item.OldCost}, New: domain.CatalogPrices{Price: item.NewPrice, Cost: item.NewCost}})
		changed = append(changed, item)
	}
	return rises, changed
}

func signedImpact(costs caseCosts, rises domain.PriceRises) (SignedQuotePrices, bool) {
	before := domain.CaseProfitOf(costs.input)
	raised := costs.input
	raised.Quote.Items = rises.WithNewCosts(raised.Quote.Items)
	raised.Changes.Items = rises.WithNewCosts(raised.Changes.Items)
	after := domain.CaseProfitOf(raised)
	return SignedQuotePrices{
		CaseID: costs.caseID, CaseName: costs.Name, Revenue: after.Revenue, Profit: before.Profit, ProfitAfter: after.Profit, AtMost: after.AtMost,
	}, before.Profit != after.Profit
}

const openQuoteOfRealCase = `q.status IN ('` + string(QuoteDraft) + `', '` + string(QuoteSent) + `') AND NOT c.is_sample AND c.archived_at IS NULL AND c.accepted_at IS NULL`

func (s *Store) openQuotes(ctx context.Context) ([]openQuote, error) {
	quotes := []openQuote{}
	err := eachRow(ctx, s.db, "open quotes",
		`SELECT q.id, q.case_id, c.name, q.version, q.status, q.tax_rate, q.discount FROM quotes q JOIN cases c ON c.id = q.case_id
		 WHERE `+openQuoteOfRealCase+` ORDER BY c.updated_at DESC, q.id DESC`, nil,
		func(row rowScanner) error {
			var quote openQuote
			err := row.Scan(&quote.QuoteID, &quote.CaseID, &quote.CaseName, &quote.Version, &quote.Status, &quote.TaxRate, &quote.discount)
			quotes = append(quotes, quote)
			return err
		})
	return quotes, err
}

func (s *Store) openQuoteItems(ctx context.Context) (map[int64][]domain.LineItem, error) {
	items := map[int64][]domain.LineItem{}
	err := eachRow(ctx, s.db, "open quote items",
		`SELECT owner_id, `+lineItemColumns+` FROM line_items
		 WHERE owner_kind = ? AND owner_id IN (SELECT q.id FROM quotes q JOIN cases c ON c.id = q.case_id WHERE `+openQuoteOfRealCase+`)
		 ORDER BY owner_id, position`, []any{ownerQuote},
		func(row rowScanner) error {
			var quoteID int64
			var item domain.LineItem
			err := row.Scan(append([]any{&quoteID}, lineItemTargets(&item)...)...)
			items[quoteID] = append(items[quoteID], item)
			return err
		})
	return items, err
}

type RepriceLine struct {
	Position int    `json:"position"`
	Name     string `json:"name"`
	Price    int64  `json:"price"`
	NewPrice int64  `json:"newPrice"`
	Cost     int64  `json:"cost"`
	NewCost  int64  `json:"newCost"`
}

type RepriceQuote struct {
	QuoteID int64         `json:"quoteId"`
	Lines   []RepriceLine `json:"lines"`
}

type RepriceQuotesInput struct {
	Quotes []RepriceQuote `json:"quotes"`
}

type RepricedQuotes struct {
	Updated []int64 `json:"updated"`
	Skipped []int64 `json:"skipped"`
}

var errQuoteMoved = errors.New("the quote changed since the prices were checked")

func (s *Store) RepriceQuotes(ctx context.Context, input RepriceQuotesInput) (RepricedQuotes, error) {
	result := RepricedQuotes{Updated: []int64{}, Skipped: []int64{}}
	if len(input.Quotes) == 0 {
		return result, fmt.Errorf("%w: choose the quotes to update", ErrInvalid)
	}
	for _, quote := range input.Quotes {
		for _, line := range quote.Lines {
			if line.NewPrice < 0 || line.NewCost < 0 {
				return result, fmt.Errorf("%w: unit price must not be negative", ErrInvalid)
			}
		}
	}
	err := s.inTx(ctx, func(tx *Tx) error {
		for _, quote := range input.Quotes {
			err := s.repriceQuote(ctx, tx, quote)
			switch {
			case errors.Is(err, errQuoteMoved), errors.Is(err, ErrNotFound):
				result.Skipped = append(result.Skipped, quote.QuoteID)
			case err != nil:
				return err
			default:
				result.Updated = append(result.Updated, quote.QuoteID)
			}
		}
		return nil
	})
	return result, err
}

func (s *Store) repriceQuote(ctx context.Context, tx *Tx, quote RepriceQuote) error {
	caseID, status, err := quoteState(ctx, tx, quote.QuoteID)
	if err != nil {
		return err
	}
	if status != QuoteDraft {
		return errQuoteMoved
	}
	items, err := loadItems(ctx, tx, ownerQuote, quote.QuoteID)
	if err != nil {
		return err
	}
	repriced, err := withRepricedLines(items, quote.Lines)
	if err != nil {
		return err
	}
	discount, err := quoteDiscount(ctx, tx, quote.QuoteID, nil, domain.Total(repriced))
	if errors.Is(err, ErrInvalid) {
		return errQuoteMoved
	}
	if err != nil {
		return err
	}
	_, err = s.writeQuoteItems(ctx, tx, quote.QuoteID, caseID, discount, QuoteUpdate{Items: repriced, repriced: quote.Lines})
	return err
}

func withRepricedLines(items []domain.LineItem, lines []RepriceLine) ([]domain.LineItem, error) {
	repriced := slices.Clone(items)
	for _, line := range lines {
		if line.Position < 0 || line.Position >= len(repriced) {
			return nil, errQuoteMoved
		}
		item := &repriced[line.Position]
		if item.Name != line.Name || item.UnitPrice != line.Price || item.UnitCost != line.Cost {
			return nil, errQuoteMoved
		}
		if line.NewCost != line.Cost {
			item.UsualCost = 0
		}
		item.UnitPrice, item.UnitCost = line.NewPrice, line.NewCost
	}
	return repriced, nil
}
