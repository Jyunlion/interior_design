package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type ConstructionScope struct {
	UnscheduledTrades []string   `json:"unscheduledTrades,omitempty"`
	FinishedAt        *time.Time `json:"constructionFinishedAt,omitempty"`
}

type agreedTradeScan struct {
	Trade    string `json:"trade"`
	Net      int64  `json:"net"`
	Deducted bool   `json:"deducted"`
	AgreedAt string `json:"agreedAt"`
}

const agreedTradesColumn = `(SELECT CAST(json_agg(json_build_object('trade', agreed.trade, 'net', agreed.net, 'deducted', agreed.deducted, 'agreedAt', agreed.agreed_at) ORDER BY agreed.agreed_at, agreed.first_line) AS TEXT) FROM (
	SELECT li.trade, SUM(li.quantity_milli * li.unit_price) AS net, bool_or(li.quantity_milli * li.unit_price < 0) AS deducted, work.agreed_at, MIN(li.id) AS first_line
	FROM (
		SELECT CAST(? AS TEXT) AS owner_kind, q.id, COALESCE(q.confirmed_at, '') AS agreed_at FROM quotes q
		WHERE q.case_id = c.id AND q.status = ? AND q.version = (SELECT MAX(latest.version) FROM quotes latest WHERE latest.case_id = q.case_id AND latest.status = q.status)
		UNION ALL
		SELECT CAST(? AS TEXT), o.id, COALESCE(o.decided_at, '') FROM change_orders o WHERE o.case_id = c.id AND o.status = ?
	) work JOIN line_items li ON li.owner_kind = work.owner_kind AND li.owner_id = work.id
	GROUP BY work.owner_kind, work.id, work.agreed_at, li.trade) agreed)`

const wentToAcceptanceColumn = `GREATEST(c.construction_finished_at, c.accepted_at, c.handover_signed_at,
	(SELECT MAX(l.sent_at) FROM share_links l WHERE l.case_id = c.id AND l.kind IN (?, ?) AND l.revoked_at IS NULL AND l.sent_at <> ''))`

func (s *Store) ConstructionScope(ctx context.Context, caseID int64) (ConstructionScope, error) {
	var finishedAt, wentToAcceptanceAt, rawAgreed, rawScheduled sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT c.construction_finished_at, `+wentToAcceptanceColumn+`, `+agreedTradesColumn+`,
		   (SELECT CAST(json_agg(a.trade) AS TEXT) FROM crew_assignments a WHERE a.case_id = c.id)
		 FROM cases c WHERE c.id = ?`,
		ShareAcceptance, ShareHandover, ownerQuote, QuoteConfirmed, ownerChangeOrder, ChangeOrderApproved, caseID).
		Scan(&finishedAt, &wentToAcceptanceAt, &rawAgreed, &rawScheduled)
	if err != nil {
		return ConstructionScope{}, notFoundIfNoRows(err)
	}
	scope := ConstructionScope{FinishedAt: parseTime(finishedAt)}
	var lines []agreedTradeScan
	var scheduled []string
	for raw, target := range map[*sql.NullString]any{&rawAgreed: &lines, &rawScheduled: &scheduled} {
		if !raw.Valid {
			continue
		}
		if err := json.Unmarshal([]byte(raw.String), target); err != nil {
			return ConstructionScope{}, fmt.Errorf("decode construction scope: %w", err)
		}
	}
	agreed := []domain.AgreedTrade{}
	for _, line := range lines {
		if !wentToAcceptanceAt.Valid || line.AgreedAt > wentToAcceptanceAt.String {
			agreed = append(agreed, domain.AgreedTrade{Trade: line.Trade, Net: line.Net, Deducted: line.Deducted})
		}
	}
	scope.UnscheduledTrades = domain.UnscheduledTrades(agreed, scheduled)
	return scope, nil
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
