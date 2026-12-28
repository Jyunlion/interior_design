package store

import (
	"context"
	"fmt"
	"math"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type EstimateSource struct {
	Cases         int    `json:"cases"`
	SameHouseType bool   `json:"sameHouseType"`
	MissingArea   int    `json:"missingArea"`
	Needed        int    `json:"needed"`
	From          string `json:"from"`
	To            string `json:"to"`
}

type EstimateSuggestion struct {
	Source EstimateSource `json:"source"`
	Lines  []EstimateLine `json:"lines"`
	Raises string         `json:"raises"`
	Lowers string         `json:"lowers"`
}

type EstimateSuggestionInput struct {
	AreaMilli int64
	HouseType IntakeHouseType
	Level     domain.EstimateLevel
}

var estimateStarterTrades = []string{"保護", "拆除", "水電", "泥作", "防水", "木作", "油漆", "系統櫃", "燈具", "清潔"}

var estimateUsuallyExcluded = []struct {
	name    string
	aliases []string
}{
	{name: "設計費", aliases: []string{"設計"}},
	{name: "冷氣", aliases: []string{"空調"}},
	{name: "家電", aliases: []string{"電器"}},
	{name: "活動家具", aliases: []string{"家具"}},
}

const estimateLowers = "保留還能用的地板、門片或廚具\n減少訂製櫃體，改用現成家具\n先做必要的部分，其他以後再做"

func estimateRaises(houseType IntakeHouseType) string {
	common := "更改格局，或廚房、浴室位置\n增加訂製櫃體\n選用較高等級的建材、五金或設備"
	switch houseType {
	case IntakeHouseOld:
		return "拆除後發現漏水、壁癌或結構需要處理\n水電管線需要全部更新\n" + common
	case IntakeHouseResale:
		return "拆除後發現漏水、管線老舊或牆面不平\n" + common
	}
	return common
}

func (s *Store) SuggestEstimate(ctx context.Context, caseID int64, input EstimateSuggestionInput) (EstimateSuggestion, error) {
	basis := EstimateInput{AreaMilli: input.AreaMilli, HouseType: input.HouseType, Level: input.Level}
	if _, err := basis.normalized(); err != nil {
		return EstimateSuggestion{}, err
	}
	var found int
	if err := s.db.QueryRowContext(ctx, `SELECT 1 FROM cases WHERE id = ?`, caseID).Scan(&found); err != nil {
		return EstimateSuggestion{}, notFoundIfNoRows(err)
	}
	return suggestEstimate(ctx, s.db, caseID, basis.basis())
}

const (
	caseHouseType  = `COALESCE(NULLIF(e.house_type, ''), i.house_type, '')`
	caseHouseJoins = `LEFT JOIN LATERAL (SELECT area_milli, house_type FROM case_estimates WHERE case_id = c.id ORDER BY version DESC LIMIT 1) e ON true
		 LEFT JOIN LATERAL (SELECT house_type FROM client_intakes WHERE case_id = c.id LIMIT 1) i ON true`
)

type datedQuote struct {
	domain.PastQuote
	confirmedOn string
}

func suggestEstimate(ctx context.Context, q queryer, caseID int64, basis domain.EstimateBasis) (EstimateSuggestion, error) {
	houseType := IntakeHouseType(basis.HouseType)
	suggestion := EstimateSuggestion{Source: EstimateSource{Needed: domain.EstimateMinCases}, Raises: estimateRaises(houseType), Lowers: estimateLowers}
	quotes, err := pastQuotes(ctx, q, caseID)
	if err != nil {
		return suggestion, err
	}
	remembered, err := rememberedEstimates(ctx, q, basis)
	if err != nil {
		return suggestion, err
	}
	pool := domain.EstimatePoolOf(pastQuotesOf(quotes), basis.HouseType)
	suggestion.Source.Cases, suggestion.Source.SameHouseType = len(pool.Quotes), pool.SameHouseType
	for _, quote := range quotes {
		if quote.AreaMilli <= 0 {
			suggestion.Source.MissingArea++
			continue
		}
		if !quote.Usable() || (pool.SameHouseType && quote.HouseType != basis.HouseType) {
			continue
		}
		suggestion.Source.From, suggestion.Source.To = earliest(suggestion.Source.From, quote.confirmedOn), max(suggestion.Source.To, quote.confirmedOn)
	}
	suggestion.Lines = estimateLinesOf(pool, basis, remembered)
	return suggestion, nil
}

func earliest(a, b string) string {
	if a == "" {
		return b
	}
	return min(a, b)
}

func pastQuotesOf(quotes []datedQuote) []domain.PastQuote {
	past := make([]domain.PastQuote, len(quotes))
	for i, quote := range quotes {
		past[i] = quote.PastQuote
	}
	return past
}

func pastQuotes(ctx context.Context, q queryer, exceptCaseID int64) ([]datedQuote, error) {
	const latestConfirmed = `SELECT DISTINCT ON (case_id) id, case_id, discount, confirmed_at FROM quotes WHERE status = '` + string(QuoteConfirmed) + `' AND case_id <> ? ORDER BY case_id, version DESC`
	quotes := []datedQuote{}
	positions := map[int64]int{}
	err := eachRow(ctx, q, "past quotes",
		`SELECT q.id, q.discount, COALESCE(q.confirmed_at, ''), c.area_ping, COALESCE(e.area_milli, 0), `+caseHouseType+`
		 FROM (`+latestConfirmed+`) q
		 JOIN `+realCases+` c ON c.id = q.case_id
		 `+caseHouseJoins+`
		 ORDER BY q.confirmed_at DESC, q.id DESC`, []any{exceptCaseID},
		func(row rowScanner) error {
			var id, estimateArea int64
			var areaPing float64
			var confirmedAt string
			var quote datedQuote
			if err := row.Scan(&id, &quote.Discount, &confirmedAt, &areaPing, &estimateArea, &quote.HouseType); err != nil {
				return err
			}
			if quote.AreaMilli = int64(math.Round(areaPing * 1000)); quote.AreaMilli <= 0 {
				quote.AreaMilli = estimateArea
			}
			if confirmedAt != "" {
				quote.confirmedOn = mustParseTime(confirmedAt).In(domain.Taipei).Format(time.DateOnly)
			}
			positions[id] = len(quotes)
			quotes = append(quotes, quote)
			return nil
		})
	if err != nil {
		return nil, err
	}
	err = eachRow(ctx, q, "past quote items",
		`SELECT li.owner_id, li.trade, li.quantity_milli, GREATEST(li.unit_price, li.usual_price) FROM line_items li JOIN (`+latestConfirmed+`) q ON q.id = li.owner_id
		 WHERE li.owner_kind = ? ORDER BY li.owner_id, li.position`, []any{exceptCaseID, ownerQuote},
		func(row rowScanner) error {
			var quoteID int64
			var item domain.LineItem
			if err := row.Scan(&quoteID, &item.Trade, &item.QuantityMilli, &item.UnitPrice); err != nil {
				return err
			}
			if position, ok := positions[quoteID]; ok {
				quotes[position].Items = append(quotes[position].Items, item)
			}
			return nil
		})
	return quotes, err
}

type rememberedEstimate struct {
	trade   string
	amounts domain.EstimateRange
}

func rememberedEstimates(ctx context.Context, q queryer, basis domain.EstimateBasis) ([]rememberedEstimate, error) {
	remembered := []rememberedEstimate{}
	err := eachRow(ctx, q, "estimate defaults",
		`SELECT trade, area_milli, low_amount, high_amount FROM estimate_defaults WHERE house_type = ? AND level = ? ORDER BY updated_at DESC, trade_key LIMIT ?`,
		[]any{basis.HouseType, basis.Level, maxEstimateLines},
		func(row rowScanner) error {
			var line rememberedEstimate
			var areaMilli int64
			if err := row.Scan(&line.trade, &areaMilli, &line.amounts.Low, &line.amounts.High); err != nil {
				return err
			}
			line.amounts = domain.ScaleEstimate(line.amounts, areaMilli, basis.AreaMilli)
			remembered = append(remembered, line)
			return nil
		})
	return remembered, err
}

func estimateLinesOf(pool domain.EstimatePool, basis domain.EstimateBasis, remembered []rememberedEstimate) []EstimateLine {
	enough := len(pool.Quotes) >= domain.EstimateMinCases
	lines := []EstimateLine{}
	positions := map[string]int{}
	add := func(line EstimateLine) {
		key := domain.TradeKey(line.Name)
		if position, known := positions[key]; known {
			if lines[position].Basis == EstimateUnpriced && line.Basis != EstimateUnpriced {
				line.Name, line.Included, line.Cases = lines[position].Name, lines[position].Included, lines[position].Cases
				lines[position] = line
			}
			return
		}
		positions[key] = len(lines)
		lines = append(lines, line)
	}
	for _, trade := range pool.Suggest(basis) {
		line := EstimateLine{Name: truncateRunes(trade.Trade, maxEstimateNameRunes-1), Included: trade.Common || !enough, Cases: trade.Cases}
		if trade.Low > 0 {
			line.Low, line.High, line.Basis = trade.Low, trade.High, EstimateFromCases
		}
		add(line)
	}
	if !enough {
		for _, trade := range estimateStarterTrades {
			add(EstimateLine{Name: trade, Included: true})
		}
	}
	for _, line := range remembered {
		if line.amounts.Low > 0 {
			add(EstimateLine{Name: line.trade, Included: !enough, Low: line.amounts.Low, High: line.amounts.High, Basis: EstimateRemembered})
		}
	}
	lines = slices.DeleteFunc(lines, func(line EstimateLine) bool { return !line.Included && line.Basis == EstimateUnpriced })
	excluded := usuallyExcluded(lines)
	return append(lines[:min(len(lines), maxEstimateLines-len(excluded))], excluded...)
}

func usuallyExcluded(lines []EstimateLine) []EstimateLine {
	excluded := []EstimateLine{}
	for _, usual := range estimateUsuallyExcluded {
		listed := slices.ContainsFunc(lines, func(line EstimateLine) bool {
			return domain.SameTrade(line.Name, usual.name) || slices.ContainsFunc(usual.aliases, func(alias string) bool { return domain.SameTrade(line.Name, alias) })
		})
		if !listed {
			excluded = append(excluded, EstimateLine{Name: usual.name})
		}
	}
	return excluded
}

func rememberEstimate(ctx context.Context, tx *Tx, caseID int64, input EstimateInput, now string) error {
	if sample, err := isSampleCase(ctx, tx, caseID); err != nil || sample {
		return err
	}
	for _, line := range input.Lines {
		if !line.Included || line.Basis != EstimateManual {
			continue
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO estimate_defaults (trade_key, house_type, level, trade, area_milli, low_amount, high_amount, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT (trade_key, house_type, level) DO UPDATE SET trade = EXCLUDED.trade, area_milli = EXCLUDED.area_milli,
			   low_amount = EXCLUDED.low_amount, high_amount = EXCLUDED.high_amount, updated_at = EXCLUDED.updated_at`,
			domain.TradeKey(line.Name), input.HouseType, input.Level, line.Name, input.AreaMilli, line.Low, line.High, now); err != nil {
			return fmt.Errorf("remember estimate line: %w", err)
		}
	}
	return nil
}
