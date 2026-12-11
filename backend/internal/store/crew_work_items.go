package store

import (
	"context"
	"fmt"
	"strings"
)

type CrewWorkItem struct {
	Name              string `json:"name"`
	BrandModel        string `json:"brandModel"`
	Unit              string `json:"unit"`
	QuantityMilli     int64  `json:"quantityMilli"`
	Note              string `json:"note"`
	ChangeOrderNumber int64  `json:"changeOrderNumber"`
	ChangeOrderTitle  string `json:"changeOrderTitle"`
}

type CrewWork struct {
	HasConfirmedQuote bool           `json:"hasConfirmedQuote"`
	Items             []CrewWorkItem `json:"items"`
}

func (s *Store) CrewWorkForTrade(ctx context.Context, caseID int64, trade string) (CrewWork, error) {
	work := CrewWork{Items: []CrewWorkItem{}}
	if err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM quotes WHERE case_id = ? AND status = ?)`, caseID, QuoteConfirmed).Scan(&work.HasConfirmedQuote); err != nil {
		return CrewWork{}, fmt.Errorf("check confirmed quote: %w", err)
	}
	trade = strings.TrimSpace(trade)
	if trade == "" {
		return work, nil
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT name, brand_model, unit, quantity_milli, note, change_order_number, change_order_title FROM (
		   SELECT li.name, li.brand_model, li.unit, li.quantity_milli, li.note, 0 AS change_order_number, '' AS change_order_title, li.position
		   FROM line_items li JOIN quotes q ON li.owner_kind = ? AND li.owner_id = q.id
		   WHERE q.case_id = ? AND q.status = ? AND TRIM(li.trade) = ?
		     AND q.version = (SELECT MAX(latest.version) FROM quotes latest WHERE latest.case_id = q.case_id AND latest.status = ?)
		   UNION ALL
		   SELECT li.name, li.brand_model, li.unit, li.quantity_milli, li.note, o.number, o.title, li.position
		   FROM line_items li JOIN change_orders o ON li.owner_kind = ? AND li.owner_id = o.id
		   WHERE o.case_id = ? AND o.status = ? AND TRIM(li.trade) = ?
		 ) work ORDER BY change_order_number, position`,
		ownerQuote, caseID, QuoteConfirmed, trade, QuoteConfirmed,
		ownerChangeOrder, caseID, ChangeOrderApproved, trade)
	if err != nil {
		return CrewWork{}, fmt.Errorf("list crew work: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var item CrewWorkItem
		if err := rows.Scan(&item.Name, &item.BrandModel, &item.Unit, &item.QuantityMilli, &item.Note, &item.ChangeOrderNumber, &item.ChangeOrderTitle); err != nil {
			return CrewWork{}, fmt.Errorf("scan crew work: %w", err)
		}
		work.Items = append(work.Items, item)
	}
	if err := rows.Err(); err != nil {
		return CrewWork{}, fmt.Errorf("iterate crew work: %w", err)
	}
	return work, nil
}
