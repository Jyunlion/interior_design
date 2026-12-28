package store

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type LookbackExpense struct {
	ID      int64  `json:"id"`
	SpentOn string `json:"spentOn"`
	Payee   string `json:"payee"`
	Note    string `json:"note"`
	Amount  int64  `json:"amount"`
}

type CostChange struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	Unit       string `json:"unit"`
	BrandModel string `json:"brandModel"`
	CaseCost   int64  `json:"caseCost"`
	From       int64  `json:"from"`
	To         int64  `json:"to"`
}

type LearnedTradeCosts struct {
	Trade string       `json:"trade"`
	On    string       `json:"on"`
	Items []CostChange `json:"items"`
}

type LookbackTrade struct {
	domain.LookbackTrade
	Expenses []LookbackExpense   `json:"expenses"`
	Refusal  domain.LearnRefusal `json:"refusal"`
	Changes  []CostChange        `json:"changes"`
	Learned  *LearnedTradeCosts  `json:"learned"`
}

type CaseLookback struct {
	CaseName string            `json:"caseName"`
	Sample   bool              `json:"sample"`
	Report   *CaseProfitReport `json:"report"`
	domain.CaseLookback
	Trades []LookbackTrade `json:"trades"`
	Kept   int             `json:"kept,omitempty"`
}

type LearnCostItem struct {
	ID   int64 `json:"id"`
	From int64 `json:"from"`
	To   int64 `json:"to"`
}

type LearnCostsInput struct {
	Trade string          `json:"trade"`
	Items []LearnCostItem `json:"items"`
}

type UnlearnCostsInput struct {
	Trade string `json:"trade"`
}

type lookbackParts struct {
	costs    caseCosts
	expenses []Expense
	catalog  []CatalogItem
	sample   bool
	learned  []LearnedTradeCosts
}

func (s *Store) CaseLookback(ctx context.Context, caseID int64) (CaseLookback, error) {
	parts, err := s.lookbackParts(ctx, caseID)
	if err != nil {
		return CaseLookback{}, err
	}
	return parts.lookback(), nil
}

func (s *Store) lookbackParts(ctx context.Context, caseID int64) (lookbackParts, error) {
	var parts lookbackParts
	var costs []caseCosts
	err := s.Together(ctx,
		readInto(&costs, func(ctx context.Context) ([]caseCosts, error) { return s.listCaseCosts(ctx, `c.id = ?`, caseID) }),
		readInto(&parts.expenses, func(ctx context.Context) ([]Expense, error) { return s.ListExpenses(ctx, caseID) }),
		readInto(&parts.catalog, s.WholeCatalog),
		func(ctx context.Context) error {
			return notFoundIfNoRows(s.db.QueryRowContext(ctx, `SELECT is_sample FROM cases WHERE id = ?`, caseID).Scan(&parts.sample))
		})
	if err != nil {
		return parts, err
	}
	if len(costs) == 0 {
		return parts, ErrNotFound
	}
	parts.costs = costs[0]
	parts.learned, err = parseLearnedCosts(parts.costs.Learned)
	return parts, err
}

func parseLearnedCosts(encoded string) ([]LearnedTradeCosts, error) {
	learned := []LearnedTradeCosts{}
	if err := json.Unmarshal([]byte(encoded), &learned); err != nil {
		return nil, fmt.Errorf("decode learned costs: %w", err)
	}
	return learned, nil
}

func learnedAt(learned []LearnedTradeCosts, trade string) int {
	return slices.IndexFunc(learned, func(known LearnedTradeCosts) bool { return domain.SameTrade(known.Trade, trade) })
}

func (parts lookbackParts) lookback() CaseLookback {
	lookback := CaseLookback{CaseName: parts.costs.Name, Sample: parts.sample, Report: parts.costs.report(parts.costs.input), Trades: []LookbackTrade{}}
	if lookback.Report == nil {
		return lookback
	}
	found := domain.CaseLookbackOf(parts.costs.input)
	lookback.CaseLookback = found
	expenses := make(map[int64]Expense, len(parts.expenses))
	for _, expense := range parts.expenses {
		expenses[expense.ID] = expense
	}
	for _, trade := range found.Trades {
		shown := LookbackTrade{LookbackTrade: trade, Expenses: []LookbackExpense{}, Changes: []CostChange{}, Refusal: found.LearnRefusal(trade)}
		for _, id := range trade.ExpenseIDs {
			if expense, ok := expenses[id]; ok {
				shown.Expenses = append(shown.Expenses, LookbackExpense{ID: id, SpentOn: expense.SpentOn, Payee: expense.Payee, Note: expense.Note, Amount: expense.Amount})
			}
		}
		slices.SortStableFunc(shown.Expenses, func(a, b LookbackExpense) int { return cmp.Compare(b.Amount, a.Amount) })
		if known := learnedAt(parts.learned, trade.Trade); known >= 0 {
			shown.Learned = &parts.learned[known]
		} else if shown.Refusal == domain.LearnPossible {
			shown.Changes, shown.Refusal = parts.costChanges(trade)
		}
		lookback.Trades = append(lookback.Trades, shown)
	}
	return lookback
}

func (parts lookbackParts) costChanges(trade domain.LookbackTrade) ([]CostChange, domain.LearnRefusal) {
	costs := trade.LearnedCosts(slices.Concat(parts.costs.input.Quote.Items, parts.costs.input.Changes.Items))
	changes, listed := []CostChange{}, false
	for _, item := range parts.catalog {
		cost, ok := costs[domain.CostKeyOf(item.Trade, item.Name, item.Unit, item.BrandModel)]
		if !ok {
			continue
		}
		listed = true
		if cost.NewCost > item.UnitCost {
			changes = append(changes, CostChange{ID: item.ID, Name: item.Name, Unit: item.Unit, BrandModel: item.BrandModel, CaseCost: cost.CaseCost, From: item.UnitCost, To: cost.NewCost})
		}
	}
	switch {
	case !listed:
		return changes, domain.LearnNoItems
	case len(changes) == 0:
		return changes, domain.LearnUpToDate
	}
	return changes, domain.LearnPossible
}

func (s *Store) LearnCosts(ctx context.Context, caseID int64, input LearnCostsInput) (CaseLookback, error) {
	parts, err := s.lookbackParts(ctx, caseID)
	if err != nil {
		return CaseLookback{}, err
	}
	if parts.sample {
		return CaseLookback{}, fmt.Errorf("%w: the sample case does not change the item library", ErrWrongState)
	}
	lookback := parts.lookback()
	position := slices.IndexFunc(lookback.Trades, func(trade LookbackTrade) bool { return domain.SameTrade(trade.Trade, input.Trade) })
	if position < 0 || len(input.Items) == 0 || lookback.Report == nil || !lookback.Report.Completed {
		return CaseLookback{}, fmt.Errorf("%w: choose the costs to update", ErrInvalid)
	}
	chosen, err := chosenChanges(lookback.Trades[position].Changes, input.Items)
	if err != nil {
		return CaseLookback{}, err
	}
	err = s.changeLearnedCosts(ctx, caseID, func(tx *Tx, learned []LearnedTradeCosts) ([]LearnedTradeCosts, error) {
		if learnedAt(learned, input.Trade) >= 0 {
			return nil, errCostsChanged
		}
		for _, change := range chosen {
			if changed, err := s.moveCatalogCost(ctx, tx, change.ID, change.From, change.To); err != nil || !changed {
				return nil, cmp.Or(err, errCostsChanged)
			}
		}
		return append(learned, LearnedTradeCosts{Trade: lookback.Trades[position].Trade, On: s.today(), Items: chosen}), nil
	})
	if err != nil {
		return CaseLookback{}, err
	}
	return s.CaseLookback(ctx, caseID)
}

var errCostsChanged = fmt.Errorf("%w: the item library costs changed", ErrContentChanged)

func chosenChanges(offered []CostChange, items []LearnCostItem) ([]CostChange, error) {
	chosen := []CostChange{}
	for _, item := range items {
		position := slices.IndexFunc(offered, func(change CostChange) bool {
			return change.ID == item.ID && change.From == item.From && change.To == item.To
		})
		if position < 0 {
			return nil, errCostsChanged
		}
		chosen = append(chosen, offered[position])
	}
	return chosen, nil
}

func (s *Store) UnlearnCosts(ctx context.Context, caseID int64, input UnlearnCostsInput) (CaseLookback, error) {
	kept := 0
	err := s.changeLearnedCosts(ctx, caseID, func(tx *Tx, learned []LearnedTradeCosts) ([]LearnedTradeCosts, error) {
		position := learnedAt(learned, input.Trade)
		if position < 0 {
			return nil, errCostsChanged
		}
		for _, change := range learned[position].Items {
			restored, err := s.moveCatalogCost(ctx, tx, change.ID, change.To, change.From)
			if err != nil {
				return nil, err
			}
			if !restored {
				kept++
			}
		}
		return slices.Delete(learned, position, position+1), nil
	})
	if err != nil {
		return CaseLookback{}, err
	}
	lookback, err := s.CaseLookback(ctx, caseID)
	lookback.Kept = kept
	return lookback, err
}

func (s *Store) changeLearnedCosts(ctx context.Context, caseID int64, change func(*Tx, []LearnedTradeCosts) ([]LearnedTradeCosts, error)) error {
	return s.inTx(ctx, func(tx *Tx) error {
		var stored string
		if err := tx.QueryRowContext(ctx, `SELECT learned_costs FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&stored); err != nil {
			return notFoundIfNoRows(err)
		}
		learned, err := parseLearnedCosts(stored)
		if err != nil {
			return err
		}
		if learned, err = change(tx, learned); err != nil {
			return err
		}
		encoded, err := json.Marshal(learned)
		if err != nil {
			return fmt.Errorf("encode learned costs: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE cases SET learned_costs = ? WHERE id = ?`, string(encoded), caseID); err != nil {
			return fmt.Errorf("save learned costs: %w", err)
		}
		return nil
	})
}

func (s *Store) moveCatalogCost(ctx context.Context, tx *Tx, id, from, to int64) (bool, error) {
	now := s.timestamp()
	result, err := tx.ExecContext(ctx, `UPDATE catalog_items SET unit_cost = ?, updated_at = ?, cost_set_at = ?, price_set_at = `+catalogPriceSetAt+` WHERE id = ? AND unit_cost = ?`, to, now, now, id, from)
	if err != nil {
		return false, fmt.Errorf("update catalog cost: %w", err)
	}
	moved, err := result.RowsAffected()
	return moved == 1, err
}

func (s *Store) tradeLessons(ctx context.Context, quotedCaseID int64) ([]domain.TradeLesson, error) {
	finished, err := s.listCaseCosts(ctx, `c.id <> ? AND c.id IN (`+habitCases+`)`, quotedCaseID)
	if err != nil {
		return nil, err
	}
	slices.SortFunc(finished, func(a, b caseCosts) int {
		return cmp.Or(cmp.Compare(b.AcceptedAt, a.AcceptedAt), cmp.Compare(b.caseID, a.caseID))
	})
	lookbacks := make([]domain.FinishedLookback, len(finished))
	for i, c := range finished {
		learned, err := parseLearnedCosts(c.Learned)
		if err != nil {
			return nil, err
		}
		lookbacks[i].Lookback = domain.CaseLookbackOf(c.input)
		for _, trade := range learned {
			lookbacks[i].LearnedTrades = append(lookbacks[i].LearnedTrades, trade.Trade)
		}
	}
	return domain.TradeLessonsOf(lookbacks), nil
}
