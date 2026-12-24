package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
)

const crewVisitTerms = `a.trade, a.starts_on, a.ends_on, a.sunday_work, c.address, c.work_hours, c.off_weekdays, c.work_on_holidays, c.extra_off_dates`

var (
	linkFingerprint = fingerprintOf(`CASE l.kind
		WHEN '` + string(ShareQuote) + `' THEN (SELECT json_agg(json_build_array(m.name, m.amount, m.paid_amount, m.requested_at IS NOT NULL, m.retention_months, m.trigger_kind, m.trigger_trade) ORDER BY m.position, m.id)
			FROM payment_milestones m WHERE m.case_id = l.case_id AND m.kind = '` + string(MilestoneConstruction) + `')
		WHEN '` + string(ShareChangeOrder) + `' THEN (SELECT json_build_array(c.finish_on) FROM change_orders o JOIN cases c ON c.id = o.case_id WHERE o.id = l.target_id AND o.extra_days > 0)
		WHEN '` + string(ShareSettlement) + `' THEN (SELECT json_build_array(s.snapshot,
				(SELECT json_agg(json_build_array(r.refunded_on, r.amount, r.method, r.account_last5) ORDER BY r.id) FROM client_refunds r WHERE r.case_id = s.case_id))
			FROM settlements s WHERE s.id = l.target_id)
		WHEN '` + string(ShareAcceptance) + `' THEN (SELECT json_agg(json_build_array(p.location, p.trade, p.description, p.status,
				(SELECT json_agg(ph.id ORDER BY ph.id) FROM photos ph WHERE ph.case_id = p.case_id AND ph.punch_item_id = p.id)) ORDER BY p.id)
			FROM punch_items p WHERE p.case_id = l.case_id)
		WHEN '` + string(ShareHandover) + `' THEN (SELECT json_agg(json_build_array(h.name, h.quantity, h.note, h.photo_id) ORDER BY h.position, h.id) FROM handover_items h WHERE h.case_id = l.case_id)
		WHEN '` + string(ShareCrew) + `' THEN (SELECT json_build_array(` + crewVisitTerms + `, a.note || CASE WHEN a.work_standards = '[]' THEN '' ELSE a.work_standards END, a.agreed_pay, a.day_rate, c.site_rules)
			FROM crew_assignments a JOIN cases c ON c.id = a.case_id WHERE a.id = l.target_id)
	END`)
	crewVisitFingerprint = fingerprintOf(`json_build_array(` + crewVisitTerms + `)`)
	statementFingerprint = fingerprintOf(`(SELECT json_agg(json_build_array(e.case_id, e.spent_on, e.trade, e.note, e.amount, e.paid, e.paid_on, e.expected_pay_on) ORDER BY e.id) FROM case_expenses e WHERE ` + crewPayeeMatch + ` AND ` + notOfSample("e.case_id") + `)`)
)

var guardedShareKinds = []string{string(ShareQuote), string(ShareChangeOrder), string(ShareSettlement), string(ShareAcceptance), string(ShareHandover), string(ShareCrew)}

func fingerprintOf(content string) string {
	return `encode(sha256(convert_to(COALESCE((` + content + `)::text, ''), 'UTF8')), 'hex')`
}

func (s *Store) LinkFingerprint(ctx context.Context, link ShareLink) (string, error) {
	if !slices.Contains(guardedShareKinds, string(link.Kind)) {
		return "", nil
	}
	var fingerprint string
	if err := s.db.QueryRowContext(ctx, `SELECT `+linkFingerprint+` FROM share_links l WHERE l.token = ?`, link.Token).Scan(&fingerprint); err != nil {
		return "", fmt.Errorf("fingerprint shared content: %w", notFoundIfNoRows(err))
	}
	return fingerprint, nil
}

func ensureLinkSeen(ctx context.Context, tx *Tx, kind ShareKind, targetID int64, seen []string) error {
	var baseline, current, currentVisit string
	visit := `''`
	if kind == ShareCrew {
		visit = `(SELECT ` + crewVisitFingerprint + ` FROM crew_assignments a JOIN cases c ON c.id = a.case_id WHERE a.id = l.target_id)`
	}
	err := tx.QueryRowContext(ctx,
		`SELECT l.content_baseline, `+linkFingerprint+`, `+visit+` FROM share_links l
		 WHERE l.kind = ? AND l.target_id = ? AND l.revoked_at IS NULL ORDER BY l.created_at DESC LIMIT 1`, kind, targetID).
		Scan(&baseline, &current, &currentVisit)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("check seen content: %w", err)
	}
	if currentVisit != "" && slices.Contains(seen, currentVisit) {
		return nil
	}
	return ensureSeen(seen, current, baseline)
}

func ensureSeen(seen []string, current, baseline string) error {
	if len(seen) == 0 {
		seen = []string{baseline}
	}
	if !slices.Contains(seen, current) {
		return fmt.Errorf("%w: shared content differs from the page", ErrContentChanged)
	}
	return nil
}

func setLinkBaseline(ctx context.Context, tx *Tx, token string) error {
	if _, err := tx.ExecContext(ctx, `UPDATE share_links l SET content_baseline = `+linkFingerprint+` WHERE l.token = ? AND l.kind = ANY(?)`, token, guardedShareKinds); err != nil {
		return fmt.Errorf("set shared content baseline: %w", err)
	}
	return nil
}

var (
	fillLinkBaselines      = `UPDATE share_links l SET content_baseline = ` + linkFingerprint + ` WHERE l.content_baseline = '' AND l.revoked_at IS NULL AND l.kind = ANY(?)`
	fillStatementBaselines = `UPDATE crew_contacts k SET statement_baseline = ` + statementFingerprint + ` WHERE k.statement_baseline = '' AND k.statement_token IS NOT NULL`
)

func fillContentBaselines(ctx context.Context, tx *Tx) error {
	if _, err := tx.ExecContext(ctx, fillLinkBaselines, guardedShareKinds); err != nil {
		return fmt.Errorf("fill shared content baselines: %w", err)
	}
	if _, err := tx.ExecContext(ctx, fillStatementBaselines); err != nil {
		return fmt.Errorf("fill crew statement baselines: %w", err)
	}
	return nil
}
