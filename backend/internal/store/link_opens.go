package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

type LinkOpen struct {
	Kind          ShareKind `json:"kind"`
	TargetID      int64     `json:"targetId"`
	FirstOpenedAt time.Time `json:"firstOpenedAt"`
	LastOpenedAt  time.Time `json:"lastOpenedAt"`
	OpenCount     int       `json:"openCount"`
}

type LinkState struct {
	Kind          ShareKind  `json:"kind"`
	TargetID      int64      `json:"targetId"`
	Token         string     `json:"token"`
	SentAt        *time.Time `json:"sentAt"`
	SendUnknown   bool       `json:"sendUnknown,omitempty"`
	FirstOpenedAt *time.Time `json:"firstOpenedAt"`
	LastOpenedAt  *time.Time `json:"lastOpenedAt"`
	OpenCount     int        `json:"openCount"`
}

const LinkVisitWindow = 10 * time.Minute

func (s *Store) RecordShareOpen(ctx context.Context, token string) (bool, error) {
	now := s.Now()
	stamp := formatTime(now)
	var opened int
	var shownBefore string
	var kind ShareKind
	var targetID, caseID int64
	err := s.db.QueryRowContext(ctx,
		`WITH opened AS (UPDATE share_links SET open_count = open_count + 1, first_opened_at = COALESCE(first_opened_at, ?), last_opened_at = ?, sent_at = COALESCE(sent_at, ?)
		 WHERE token = ? AND revoked_at IS NULL
		   AND (last_opened_at IS NULL OR last_opened_at <= ?
		     OR (kind = ? AND EXISTS (SELECT 1 FROM payment_milestones p WHERE p.id = share_links.target_id AND p.paid_recorded_at >= share_links.last_opened_at))
		     OR (kind = ? AND EXISTS (SELECT 1 FROM weekly_reports w WHERE w.case_id = share_links.case_id AND w.sent_at IS NOT NULL AND w.opened_at IS NULL))
		     OR (kind = ? AND EXISTS (SELECT 1 FROM crew_assignments a WHERE a.id = share_links.target_id AND (a.dates_seen_at IS NULL OR `+crewContentNotShown+`))))
		   RETURNING kind, target_id, case_id
		 ), seen AS (
		   UPDATE crew_assignments a SET dates_seen_at = ? FROM opened WHERE opened.kind = ? AND opened.target_id = a.id AND a.dates_seen_at IS NULL
		 ), weekly_seen AS (
		   UPDATE weekly_reports w SET opened_at = ? FROM opened WHERE opened.kind = ? AND w.case_id = opened.case_id AND w.sent_at IS NOT NULL AND w.opened_at IS NULL
		 ), shown_before AS (
		   SELECT v.shown FROM opened JOIN crew_content_views v ON v.crew_assignment_id = opened.target_id WHERE opened.kind = ? AND v.shown <> ''
		 ), content_shown AS (`+recordCrewContentShown+`)
		 SELECT COUNT(*), COALESCE(MAX(kind), ''), COALESCE(MAX(target_id), 0), COALESCE(MAX(case_id), 0),
		   CASE WHEN EXISTS (SELECT 1 FROM content_shown) THEN COALESCE((SELECT shown FROM shown_before), '') ELSE '' END FROM opened`,
		stamp, stamp, stamp, token, formatTime(now.Add(-LinkVisitWindow)), SharePayment, ShareProgress, ShareCrew, stamp, ShareCrew, stamp, ShareProgress, ShareCrew).Scan(&opened, &kind, &targetID, &caseID, &shownBefore)
	if err != nil {
		return false, fmt.Errorf("record share open: %w", err)
	}
	if shownBefore != "" {
		if err := s.noteCrewSawChanges(ctx, targetID, shownBefore, stamp); err != nil {
			return true, err
		}
	}
	if opened > 0 {
		if err := recordEstimateGiven(ctx, s.db, kind, targetID, stamp); err != nil {
			return true, err
		}
		return true, s.sendOpenedList(ctx, kind, caseID)
	}
	if recorded, err := s.recordCrewStatementOpen(ctx, token); recorded || err != nil {
		return recorded, err
	}
	return s.recordCrewScheduleOpen(ctx, token)
}

func (s *Store) ListLinkOpens(ctx context.Context, caseID int64) ([]LinkOpen, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT kind, target_id, MIN(first_opened_at), MAX(last_opened_at), SUM(open_count) FROM share_links
		 WHERE case_id = ? AND first_opened_at IS NOT NULL AND revoked_at IS NULL GROUP BY kind, target_id ORDER BY kind, target_id`, caseID)
	if err != nil {
		return nil, fmt.Errorf("list link opens: %w", err)
	}
	defer func() { _ = rows.Close() }()
	opens := []LinkOpen{}
	for rows.Next() {
		var open LinkOpen
		var first, last string
		if err := rows.Scan(&open.Kind, &open.TargetID, &first, &last, &open.OpenCount); err != nil {
			return nil, fmt.Errorf("scan link open: %w", err)
		}
		open.FirstOpenedAt = mustParseTime(first)
		open.LastOpenedAt = mustParseTime(last)
		opens = append(opens, open)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate link opens: %w", err)
	}
	return opens, nil
}

func (s *Store) ListLinkStates(ctx context.Context, caseID int64) ([]LinkState, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	states := []LinkState{}
	err := eachRow(ctx, s.db, "link states",
		`SELECT kind, target_id, (array_agg(token ORDER BY created_at DESC))[1], MAX(sent_at), MAX(sent_at) IS NULL AND NOT bool_and(sends_tracked),
		   MIN(first_opened_at), MAX(last_opened_at), SUM(open_count) FROM share_links
		 WHERE case_id = ? AND revoked_at IS NULL GROUP BY kind, target_id ORDER BY kind, target_id`, []any{caseID}, func(row rowScanner) error {
			var state LinkState
			var sent, first, last sql.NullString
			if err := row.Scan(&state.Kind, &state.TargetID, &state.Token, &sent, &state.SendUnknown, &first, &last, &state.OpenCount); err != nil {
				return err
			}
			state.SentAt, state.FirstOpenedAt, state.LastOpenedAt = parseTime(sent), parseTime(first), parseTime(last)
			states = append(states, state)
			return nil
		})
	return states, err
}

func forgetOpens(ctx context.Context, tx *Tx, kind ShareKind, targetID int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE share_links SET first_opened_at = NULL, last_opened_at = NULL, open_count = 0 WHERE kind = ? AND target_id = ? AND revoked_at IS NULL`, kind, targetID); err != nil {
		return fmt.Errorf("forget link opens: %w", err)
	}
	return nil
}
