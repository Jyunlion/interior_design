package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewWorkPay string

const (
	CrewWorkPayOpen CrewWorkPay = "open"
	CrewWorkPayNone CrewWorkPay = "none"
)

type CrewWorkItem struct {
	Key               string `json:"key"`
	Name              string `json:"name"`
	Space             string `json:"space,omitempty"`
	BrandModel        string `json:"brandModel"`
	Unit              string `json:"unit"`
	QuantityMilli     int64  `json:"quantityMilli"`
	Note              string `json:"note"`
	ChangeOrderNumber int64  `json:"changeOrderNumber"`
	ChangeOrderTitle  string `json:"changeOrderTitle"`
	ChangeOrderReason string `json:"changeOrderReason"`
	ApprovedOn        string `json:"approvedOn"`

	ExtraPay CrewWorkPay `json:"extraPay,omitempty"`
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
	items, err := s.crewWorkItems(ctx, []int64{caseID}, []string{trade})
	if err != nil {
		return CrewWork{}, err
	}
	if found := items[workKeyFor(caseID, trade)]; found != nil {
		work.Items = found
	}
	return work, nil
}

type crewWorkKey struct {
	caseID int64
	trade  string
}

func workKeyFor(caseID int64, trade string) crewWorkKey {
	return crewWorkKey{caseID: caseID, trade: domain.TradeKey(trade)}
}

func (s *Store) crewWorkItems(ctx context.Context, caseIDs []int64, trades []string) (map[crewWorkKey][]CrewWorkItem, error) {
	items := map[crewWorkKey][]CrewWorkItem{}
	if len(caseIDs) == 0 || len(trades) == 0 {
		return items, nil
	}
	wanted := map[string]bool{}
	for _, trade := range trades {
		if key := domain.TradeKey(trade); key != "" {
			wanted[key] = true
		}
	}
	err := eachRow(ctx, s.db, "crew work",
		`SELECT case_id, trade, owner_kind || ':' || owner_id || ':' || position, name, space, brand_model, unit, quantity_milli, note, change_order_number, change_order_title, change_order_reason, decided_at FROM (
		   SELECT q.case_id, TRIM(li.trade) AS trade, li.owner_kind, li.owner_id, li.name, li.space, li.brand_model, li.unit, li.quantity_milli, li.note, 0 AS change_order_number, '' AS change_order_title, '' AS change_order_reason, NULL AS decided_at, li.position
		   FROM line_items li JOIN quotes q ON li.owner_kind = ? AND li.owner_id = q.id
		   WHERE q.case_id = ANY(?) AND q.status = ? AND TRIM(li.trade) <> ''
		     AND q.version = (SELECT MAX(latest.version) FROM quotes latest WHERE latest.case_id = q.case_id AND latest.status = ?)
		   UNION ALL
		   SELECT o.case_id, TRIM(li.trade) AS trade, li.owner_kind, li.owner_id, li.name, li.space, li.brand_model, li.unit, li.quantity_milli, li.note, o.number, o.title, o.reason, o.decided_at, li.position
		   FROM line_items li JOIN change_orders o ON li.owner_kind = ? AND li.owner_id = o.id
		   WHERE o.case_id = ANY(?) AND o.status = ? AND TRIM(li.trade) <> ''
		 ) work ORDER BY case_id, change_order_number, position`,
		[]any{ownerQuote, caseIDs, QuoteConfirmed, QuoteConfirmed, ownerChangeOrder, caseIDs, ChangeOrderApproved},
		func(row rowScanner) error {
			var caseID int64
			var trade string
			var item CrewWorkItem
			var decidedAt sql.NullString
			if err := row.Scan(&caseID, &trade, &item.Key, &item.Name, &item.Space, &item.BrandModel, &item.Unit, &item.QuantityMilli, &item.Note, &item.ChangeOrderNumber, &item.ChangeOrderTitle, &item.ChangeOrderReason, &decidedAt); err != nil {
				return err
			}
			key := workKeyFor(caseID, trade)
			if !wanted[key.trade] {
				return nil
			}
			item.ApprovedOn = taipeiDate(parseTime(decidedAt))
			items[key] = append(items[key], item)
			return nil
		})
	return items, err
}

type CrewUnfinishedItem struct {
	Key               string `json:"key"`
	Name              string `json:"name"`
	Space             string `json:"space,omitempty"`
	ChangeOrderNumber int64  `json:"changeOrderNumber"`
}

func decodeUnfinished(raw string) ([]CrewUnfinishedItem, error) {
	items := []CrewUnfinishedItem{}
	if raw == "" {
		return items, nil
	}
	if err := json.Unmarshal([]byte(raw), &items); err != nil {
		return nil, fmt.Errorf("decode unfinished crew work: %w", err)
	}
	return items, nil
}

func (s *Store) unfinishedCrewWork(ctx context.Context, assignmentID int64, keys []string) (string, error) {
	unfinished := []CrewUnfinishedItem{}
	if len(keys) > 0 {
		var caseID int64
		var trade string
		err := s.db.QueryRowContext(ctx, `SELECT case_id, trade FROM crew_assignments WHERE id = ?`, assignmentID).Scan(&caseID, &trade)
		if err != nil {
			return "", notFoundIfNoRows(err)
		}
		work, err := s.CrewWorkForTrade(ctx, caseID, trade)
		if err != nil {
			return "", err
		}
		wanted := map[string]bool{}
		for _, key := range keys {
			wanted[key] = true
		}
		for _, item := range work.Items {
			if wanted[item.Key] {
				unfinished = append(unfinished, CrewUnfinishedItem{Key: item.Key, Name: item.Name, Space: item.Space, ChangeOrderNumber: item.ChangeOrderNumber})
				delete(wanted, item.Key)
			}
		}
		if len(wanted) > 0 {
			return "", fmt.Errorf("%w: crew work items changed", ErrWrongState)
		}
	}
	encoded, err := json.Marshal(unfinished)
	if err != nil {
		return "", fmt.Errorf("encode unfinished crew work: %w", err)
	}
	return string(encoded), nil
}
