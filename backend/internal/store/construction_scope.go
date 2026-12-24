package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type ConstructionScope struct {
	UnscheduledTrades []string                 `json:"unscheduledTrades,omitempty"`
	AddedAfterDone    []domain.TradeToSchedule `json:"-"`
	FinishedAt        *time.Time               `json:"constructionFinishedAt,omitempty"`
}

type agreedTradeScan struct {
	Trade       string   `json:"trade"`
	Net         int64    `json:"net"`
	Deducted    bool     `json:"deducted"`
	AgreedAt    string   `json:"agreedAt"`
	Number      int64    `json:"number"`
	InWorkOrder bool     `json:"inWorkOrder"`
	NoVisitFor  []string `json:"noVisitFor"`
}

type constructionWork struct {
	Agreed             []agreedTradeScan `json:"agreed"`
	WentToAcceptanceAt string            `json:"wentToAcceptanceAt"`
	Visits             []struct {
		Trade  string `json:"trade"`
		DoneAt string `json:"doneAt"`
	} `json:"visits"`
}

func constructionWorkOf(cases string) string {
	lineKey := `'` + string(ownerChangeOrder) + `:' || work.id || ':' || li.position`
	return strings.ReplaceAll(`json_build_object(
	'agreed', (SELECT json_agg(json_build_object('trade', agreed.trade, 'net', agreed.net, 'deducted', agreed.deducted, 'agreedAt', agreed.agreed_at, 'number', agreed.number,
			'inWorkOrder', agreed.in_work_order, 'noVisitFor', agreed.no_visit_trades::json) ORDER BY agreed.agreed_at, agreed.first_line) FROM (
		SELECT li.trade, SUM(li.quantity_milli * li.unit_price) AS net, bool_or(li.quantity_milli * li.unit_price < 0) AS deducted, work.agreed_at, work.number, work.no_visit_trades, MIN(li.id) AS first_line,
			work.number > 0 AND `+inCurrentWorkOrder("@.id", lineKey)+` AS in_work_order
		FROM (
			SELECT '`+string(ownerQuote)+`' AS owner_kind, q.id, COALESCE(q.confirmed_at, '') AS agreed_at, 0 AS number, '[]' AS no_visit_trades FROM quotes q
			WHERE q.case_id = @.id AND q.status = '`+string(QuoteConfirmed)+`' AND q.version = (SELECT MAX(latest.version) FROM quotes latest WHERE latest.case_id = q.case_id AND latest.status = q.status)
			UNION ALL
			SELECT '`+string(ownerChangeOrder)+`', o.id, COALESCE(o.decided_at, ''), o.number, o.no_visit_trades FROM change_orders o WHERE o.case_id = @.id AND o.status = '`+string(ChangeOrderApproved)+`'
		) work JOIN line_items li ON li.owner_kind = work.owner_kind AND li.owner_id = work.id
		GROUP BY work.owner_kind, work.id, work.agreed_at, work.number, work.no_visit_trades, li.trade, in_work_order) agreed),
	'wentToAcceptanceAt', GREATEST(@.construction_finished_at, @.accepted_at, @.handover_signed_at,
		(SELECT MAX(l.sent_at) FROM share_links l WHERE l.case_id = @.id AND l.kind IN ('`+string(ShareAcceptance)+`', '`+string(ShareHandover)+`') AND l.revoked_at IS NULL AND l.sent_at <> '')),
	'visits', (SELECT json_agg(json_build_object('trade', visit.trade, 'doneAt', visit.done_at)) FROM crew_assignments visit WHERE visit.case_id = @.id))`, "@", cases)
}

var workAddedAfterDoneColumn = `CASE WHEN EXISTS (SELECT 1 FROM change_orders late JOIN crew_assignments finished ON finished.case_id = late.case_id
		WHERE late.case_id = cases.id AND late.status = '` + string(ChangeOrderApproved) + `' AND finished.done_at < late.decided_at)
	THEN ` + constructionWorkOf("cases") + ` END`

func (work constructionWork) toSchedule() []domain.TradeToSchedule {
	agreed := []domain.AgreedTrade{}
	for _, line := range work.Agreed {
		if work.WentToAcceptanceAt == "" || line.AgreedAt > work.WentToAcceptanceAt {
			agreed = append(agreed, domain.AgreedTrade{Trade: line.Trade, Net: line.Net, Deducted: line.Deducted,
				ChangeOrderNumber: line.Number, AgreedAt: line.AgreedAt, InWorkOrder: line.InWorkOrder, NoVisitFor: line.NoVisitFor})
		}
	}
	scheduled := make([]domain.ScheduledTrade, len(work.Visits))
	for i, visit := range work.Visits {
		scheduled[i] = domain.ScheduledTrade{Trade: visit.Trade, DoneAt: visit.DoneAt}
	}
	return domain.TradesToSchedule(agreed, scheduled)
}

func (s *Store) ConstructionScope(ctx context.Context, caseID int64) (ConstructionScope, error) {
	return readConstructionScope(ctx, s.db, caseID)
}

type extraColumns struct {
	selected string
	args     []any
	targets  []any
}

func readConstructionScope(ctx context.Context, q scopeQueryer, caseID int64) (ConstructionScope, error) {
	return readConstructionScopeWith(ctx, q, caseID, extraColumns{})
}

func readConstructionScopeWith(ctx context.Context, q scopeQueryer, caseID int64, extra extraColumns) (ConstructionScope, error) {
	var finishedAt sql.NullString
	var raw string
	err := q.QueryRowContext(ctx, `SELECT c.construction_finished_at, CAST(`+constructionWorkOf("c")+` AS TEXT)`+extra.selected+` FROM cases c WHERE c.id = ?`,
		append(slices.Clone(extra.args), caseID)...).Scan(append([]any{&finishedAt, &raw}, extra.targets...)...)
	if err != nil {
		return ConstructionScope{}, notFoundIfNoRows(err)
	}
	var work constructionWork
	if err := json.Unmarshal([]byte(raw), &work); err != nil {
		return ConstructionScope{}, fmt.Errorf("decode construction scope: %w", err)
	}
	trades := work.toSchedule()
	scope := ConstructionScope{FinishedAt: parseTime(finishedAt), AddedAfterDone: domain.AddedAfterDone(trades)}
	for _, trade := range trades {
		scope.UnscheduledTrades = append(scope.UnscheduledTrades, trade.Trade)
	}
	return scope, nil
}

type NoVisitNeededInput struct {
	Trade string `json:"trade"`
}

func (s *Store) SetNoVisitNeeded(ctx context.Context, caseID int64, input NoVisitNeededInput) error {
	return s.inTx(ctx, func(tx *Tx) error {
		scope, err := readConstructionScope(ctx, tx, caseID)
		if err != nil {
			return err
		}
		index := slices.IndexFunc(scope.AddedAfterDone, func(added domain.TradeToSchedule) bool { return domain.SameTrade(added.Trade, input.Trade) })
		if index < 0 {
			return fmt.Errorf("%w: no added work of this trade is waiting for a visit", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE change_orders SET no_visit_trades = CAST(no_visit_trades::jsonb || to_jsonb(CAST(? AS TEXT)) AS TEXT) WHERE case_id = ? AND number = ANY(?)`,
			domain.TradeKey(input.Trade), caseID, scope.AddedAfterDone[index].ChangeOrders); err != nil {
			return fmt.Errorf("mark added work as not needing a visit: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

type ConstructionFinishedInput struct {
	Finished bool `json:"finished"`
}

func (s *Store) SetConstructionFinished(ctx context.Context, caseID int64, input ConstructionFinishedInput) error {
	return s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		var finishedAt any
		if input.Finished {
			finishedAt = now
		}
		var openCrews int
		err := tx.QueryRowContext(ctx,
			`UPDATE cases SET construction_finished_at = ? WHERE id = ?
			 RETURNING (SELECT COUNT(*) FROM crew_assignments a WHERE a.case_id = cases.id AND a.done_confirmed_at IS NULL)`, finishedAt, caseID).Scan(&openCrews)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if input.Finished && openCrews > 0 {
			return fmt.Errorf("%w: some crews are not confirmed done", ErrWrongState)
		}
		return touchCase(ctx, tx, caseID, now)
	})
}
