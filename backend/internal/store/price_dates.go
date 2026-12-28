package store

import (
	"context"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type priceDates struct{ price, cost string }

type namedAmount struct {
	name   string
	amount int64
}

type knownPriceDates struct {
	prices, costs map[namedAmount]string
}

func noPriceDates() knownPriceDates {
	return knownPriceDates{prices: map[namedAmount]string{}, costs: map[namedAmount]string{}}
}

func (known knownPriceDates) add(name string, price, cost int64, dates priceDates) {
	known.prices[namedAmount{name, price}] = max(known.prices[namedAmount{name, price}], dates.price)
	known.costs[namedAmount{name, cost}] = max(known.costs[namedAmount{name, cost}], dates.cost)
}

func (known knownPriceDates) of(item domain.LineItem, now string) priceDates {
	dates := priceDates{price: now, cost: now}
	if set, found := known.prices[namedAmount{item.Name, item.UnitPrice}]; found {
		dates.price = set
	}
	if set, found := known.costs[namedAmount{item.Name, item.UnitCost}]; found {
		dates.cost = set
	}
	return dates
}

func (known knownPriceDates) carryOver(lines []RepriceLine) {
	moved := make([]priceDates, len(lines))
	for i, line := range lines {
		moved[i] = known.of(domain.LineItem{Name: line.Name, UnitPrice: line.Price, UnitCost: line.Cost}, "")
	}
	for i, line := range lines {
		known.add(line.Name, line.NewPrice, line.NewCost, moved[i])
	}
}

const linesOfOwner = `li.owner_kind = ? AND li.owner_id = ?`

func linesSignedInCaseOf(caseID string) string {
	return `(li.owner_kind = '` + string(ownerQuote) + `' AND li.owner_id IN (SELECT id FROM quotes WHERE status = '` + string(QuoteConfirmed) + `' AND case_id = ` + caseID + `))
		OR (li.owner_kind = '` + string(ownerChangeOrder) + `' AND li.owner_id IN (SELECT id FROM change_orders WHERE status = '` + string(ChangeOrderApproved) + `' AND case_id = ` + caseID + `))`
}

func readPriceDates(ctx context.Context, tx *Tx, where string, args ...any) (knownPriceDates, error) {
	known := noPriceDates()
	if tx.forSample {
		return known, nil
	}
	err := eachRow(ctx, tx, "price dates",
		`SELECT li.name, li.unit_price, li.unit_cost, COALESCE(NULLIF(li.price_set_at, ''), q.created_at, o.created_at, ''), COALESCE(NULLIF(li.cost_set_at, ''), q.created_at, o.created_at, '')
		 FROM line_items li
		 LEFT JOIN quotes q ON li.owner_kind = '`+string(ownerQuote)+`' AND q.id = li.owner_id
		 LEFT JOIN change_orders o ON li.owner_kind = '`+string(ownerChangeOrder)+`' AND o.id = li.owner_id
		 WHERE `+where, args,
		func(row rowScanner) error {
			var name string
			var price, cost int64
			var dates priceDates
			err := row.Scan(&name, &price, &cost, &dates.price, &dates.cost)
			known.add(name, price, cost, dates)
			return err
		})
	return known, err
}

func priceDatesOf(ctx context.Context, tx *Tx, kind ownerKind, ownerID int64) (knownPriceDates, error) {
	return readPriceDates(ctx, tx, linesOfOwner, kind, ownerID)
}

func priceDatesToCopy(ctx context.Context, tx *Tx, quoteID int64) (knownPriceDates, error) {
	return readPriceDates(ctx, tx, `(`+linesOfOwner+`) OR `+linesSignedInCaseOf(`(SELECT case_id FROM quotes WHERE id = ?)`), ownerQuote, quoteID, quoteID, quoteID)
}

func priceDatesForChangeOrder(ctx context.Context, tx *Tx, orderID int64) (knownPriceDates, error) {
	return readPriceDates(ctx, tx, `(`+linesOfOwner+`) OR `+linesSignedInCaseOf(`(SELECT case_id FROM change_orders WHERE id = ?)`), ownerChangeOrder, orderID, orderID, orderID)
}
