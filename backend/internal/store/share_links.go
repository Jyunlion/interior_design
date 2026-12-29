package store

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"time"
)

type ShareKind string

var clientListKinds = []ShareKind{ShareNeeds, ShareOutlets, ShareLights, ShareCabinets, ShareDoors, ShareAircons}

func (kind ShareKind) IsClientList() bool {
	return slices.Contains(clientListKinds, kind)
}

func listNameOf(column string) string {
	names := "CASE " + column
	for _, kind := range clientListKinds {
		names += " WHEN '" + string(kind) + "' THEN '" + caseLinkNames[kind] + "'"
	}
	return names + " END"
}

const (
	ShareQuote       ShareKind = "quote"
	ShareChangeOrder ShareKind = "change_order"
	SharePayment     ShareKind = "payment"
	ShareProgress    ShareKind = "progress"
	ShareAcceptance  ShareKind = "acceptance"
	ShareSelections  ShareKind = "selections"
	ShareDocument    ShareKind = "document"
	ShareMeeting     ShareKind = "meeting"
	ShareCrew        ShareKind = "crew"
	ShareSettlement  ShareKind = "settlement"
	SharePunch       ShareKind = "punch"
	SharePeer        ShareKind = "peer"

	ShareCrewStatement ShareKind = "crew_statement"
	ShareCrewSchedule  ShareKind = "crew_schedule"

	ShareDrawingApproval ShareKind = "drawing_approval"
	ShareHandover        ShareKind = "handover"
	ShareProposal        ShareKind = "proposal"
	ShareDesignAgreement ShareKind = "design_agreement"
	ShareEstimate        ShareKind = "estimate"
	ShareNeeds           ShareKind = "needs"
	ShareOutlets         ShareKind = "outlets"
	ShareCabinets        ShareKind = "cabinets"
	ShareLights          ShareKind = "lights"
	ShareDoors           ShareKind = "doors"
	ShareAircons         ShareKind = "aircons"
	ShareCrewPrice       ShareKind = "crew_price"
	ShareCrewAsk         ShareKind = "crew_ask"
	ShareSiteWall        ShareKind = "site_wall"

	ShareConstructionContract ShareKind = "construction_contract"
)

type ShareLink struct {
	Token    string    `json:"token"`
	CaseID   int64     `json:"caseId"`
	Kind     ShareKind `json:"kind"`
	TargetID int64     `json:"targetId"`
}

type Requester struct {
	Name      string
	IP        string
	UserAgent string
	Signature string
	Seen      []string
}

var ensuredShareLink = `WITH existing AS (
	   SELECT token FROM share_links WHERE kind = ? AND target_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1
	 ), added AS (
	   INSERT INTO share_links (token, case_id, kind, target_id, created_at, content_baseline)
	   SELECT l.token, l.case_id, l.kind, l.target_id, l.created_at, CASE WHEN l.kind = ANY(?) THEN ` + linkFingerprint + ` ELSE '' END
	   FROM (SELECT CAST(? AS TEXT) AS token, CAST(? AS BIGINT) AS case_id, CAST(? AS TEXT) AS kind, CAST(? AS BIGINT) AS target_id, CAST(? AS TEXT) AS created_at) l
	   WHERE NOT EXISTS (SELECT 1 FROM existing) RETURNING token
	 ) SELECT token FROM existing UNION ALL SELECT token FROM added`

func ensureShareLink(ctx context.Context, tx *Tx, caseID int64, kind ShareKind, targetID int64, now string) (string, error) {
	fresh, err := randomToken()
	if err != nil {
		return "", err
	}
	var token string
	if err := tx.QueryRowContext(ctx, ensuredShareLink, kind, targetID, guardedShareKinds, fresh, caseID, kind, targetID, now).Scan(&token); err != nil {
		return "", fmt.Errorf("ensure share link: %w", err)
	}
	return token, nil
}

func revokeShareLinks(ctx context.Context, tx *Tx, kind ShareKind, targetID int64, now string) error {
	_, err := tx.ExecContext(ctx,
		`UPDATE share_links SET revoked_at = ? WHERE kind = ? AND target_id = ? AND revoked_at IS NULL`, now, kind, targetID)
	if err != nil {
		return fmt.Errorf("revoke share links: %w", err)
	}
	return nil
}

func activeShareToken(ctx context.Context, q interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}, kind ShareKind, targetID int64) string {
	var token string
	err := q.QueryRowContext(ctx,
		`SELECT token FROM share_links WHERE kind = ? AND target_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`,
		kind, targetID).Scan(&token)
	if err != nil {
		return ""
	}
	return token
}

func activeShareTokensForCase(ctx context.Context, q queryer, kind ShareKind, scope caseScope) (map[int64]string, error) {
	if reads, ok := caseReadsFor(ctx, scope); ok {
		return reads.shareTokensOf(ctx, q, kind)
	}
	where, args := scope.filter("case_id")
	rows, err := q.QueryContext(ctx,
		`SELECT target_id, token FROM share_links WHERE `+where+` AND kind = ? AND revoked_at IS NULL ORDER BY created_at`,
		append(args, kind)...)
	if err != nil {
		return nil, fmt.Errorf("active share tokens: %w", err)
	}
	defer func() { _ = rows.Close() }()
	tokens := map[int64]string{}
	for rows.Next() {
		var targetID int64
		var token string
		if err := rows.Scan(&targetID, &token); err != nil {
			return nil, fmt.Errorf("scan share token: %w", err)
		}
		tokens[targetID] = token
	}
	return tokens, rows.Err()
}

func (s *Store) EnsureShareLink(ctx context.Context, caseID int64, kind ShareKind, targetID int64) (string, error) {
	var token string
	err := s.inTx(ctx, func(tx *Tx) error {
		var err error
		token, err = ensureShareLink(ctx, tx, caseID, kind, targetID, s.timestamp())
		return err
	})
	return token, err
}

func (s *Store) ResolveShareLink(ctx context.Context, token string) (ShareLink, error) {
	var link ShareLink
	err := s.db.QueryRowContext(ctx,
		`SELECT token, case_id, kind, target_id FROM share_links WHERE token = ? AND revoked_at IS NULL`, token).
		Scan(&link.Token, &link.CaseID, &link.Kind, &link.TargetID)
	if err != nil {
		return ShareLink{}, notFoundIfNoRows(err)
	}
	return link, nil
}

const revokedWithdrawn = "withdrawn"

func withdrawShareLinks(ctx context.Context, tx *Tx, kind ShareKind, targetID int64, now string) error {
	_, err := tx.ExecContext(ctx,
		`UPDATE share_links SET revoked_at = ?, revoked_reason = ? WHERE kind = ? AND target_id = ? AND revoked_at IS NULL`,
		now, revokedWithdrawn, kind, targetID)
	if err != nil {
		return fmt.Errorf("withdraw share links: %w", err)
	}
	return nil
}

type ClosedShareLink struct {
	Kind      ShareKind
	Withdrawn bool
	Resent    bool
	Changed   bool
	Requested bool
}

func (s *Store) ClosedShareLink(ctx context.Context, token string) (ClosedShareLink, error) {
	var link ClosedShareLink
	err := s.db.QueryRowContext(ctx,
		`SELECT l.kind, l.revoked_reason = ?, EXISTS (SELECT 1 FROM share_links newer
		        WHERE newer.kind = l.kind AND newer.target_id = l.target_id AND newer.revoked_at IS NULL),
		        l.kind <> ? OR EXISTS (SELECT 1 FROM quotes q WHERE q.id = l.target_id AND q.content_changed_at >= l.revoked_at),
		        l.kind = ? AND EXISTS (SELECT 1 FROM payment_milestones m WHERE m.id = l.target_id AND `+awaitingClientPayment+`)
		 FROM share_links l WHERE l.token = ? AND l.revoked_at IS NOT NULL
		 UNION ALL
		 SELECT ?, false, false, false, false FROM client_intakes WHERE token = ? AND disabled_at IS NOT NULL
		 UNION ALL
		 SELECT ?, false, false, false, false FROM portfolio_links WHERE token = ? AND disabled_at IS NOT NULL
		 LIMIT 1`, revokedWithdrawn, string(ShareQuote), string(SharePayment), token, string(ShareClientIntake), token, string(SharePortfolio), token).
		Scan(&link.Kind, &link.Withdrawn, &link.Resent, &link.Changed, &link.Requested)
	return link, notFoundIfNoRows(err)
}

func (s *Store) RevokeShareLink(ctx context.Context, token string) error {
	result, err := s.db.ExecContext(ctx,
		`UPDATE share_links SET revoked_at = ? WHERE token = ? AND revoked_at IS NULL`, s.timestamp(), token)
	if err != nil {
		return fmt.Errorf("revoke share link: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) RecordShareLinkSent(ctx context.Context, token string) error {
	return s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		var kind ShareKind
		var targetID, caseID int64
		if err := tx.QueryRowContext(ctx, `UPDATE share_links SET sent_at = ? WHERE token = ? AND revoked_at IS NULL RETURNING kind, target_id, case_id`, now, token).Scan(&kind, &targetID, &caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		if kind == ShareSelections {
			if err := askAllSelections(ctx, tx, caseID, now); err != nil {
				return err
			}
		}
		if err := markListSent(ctx, tx, kind, caseID, now); err != nil {
			return err
		}
		return recordEstimateGiven(ctx, tx, kind, targetID, now)
	})
}

const sendMarksApart = time.Minute

func (s *Store) TakeBackShareLinkSent(ctx context.Context, token string) error {
	return s.inTx(ctx, func(tx *Tx) error {
		var kind ShareKind
		var targetID int64
		var opened bool
		var sent sql.NullString
		if err := tx.QueryRowContext(ctx, `SELECT kind, target_id, sent_at, first_opened_at IS NOT NULL FROM share_links WHERE token = ? AND revoked_at IS NULL FOR UPDATE`, token).Scan(&kind, &targetID, &sent, &opened); err != nil {
			return notFoundIfNoRows(err)
		}
		sentAt := parseTime(sent)
		if opened {
			return fmt.Errorf("%w: the link has already been opened", ErrWrongState)
		}
		tx.later(`UPDATE share_links SET sent_at = NULL WHERE token = ?`, token)
		if kind == ShareCrew && sentAt != nil {
			tx.later(`DELETE FROM crew_date_sends WHERE crew_assignment_id = ? AND by_phone IS NOT TRUE AND sent_at BETWEEN ? AND ?`,
				targetID, formatTime(sentAt.Add(-sendMarksApart)), formatTime(sentAt.Add(sendMarksApart)))
		}
		if kind == ShareEstimate {
			tx.later(`UPDATE case_estimates SET given_at = NULL WHERE id = ?`, targetID)
		}
		return nil
	})
}

func (s *Store) ActiveShareToken(ctx context.Context, kind ShareKind, targetID int64) string {
	return activeShareToken(ctx, s.db, kind, targetID)
}
