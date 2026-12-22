package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewContentSection string

const (
	CrewSectionStandards CrewContentSection = "standards"
	CrewSectionNote      CrewContentSection = "note"
	CrewSectionOutlets   CrewContentSection = "outlets"
)

type CrewContent struct {
	Note      string           `json:"note"`
	Standards []string         `json:"standards"`
	Outlets   []CrewOutletLine `json:"outlets"`
}

type BeforeAfter[T any] struct {
	Before T `json:"before"`
	After  T `json:"after"`
}

type CrewContentChange struct {
	Standards *BeforeAfter[[]string]         `json:"standards,omitempty"`
	Note      *BeforeAfter[string]           `json:"note,omitempty"`
	Outlets   *BeforeAfter[[]CrewOutletLine] `json:"outlets,omitempty"`
}

type CrewContentUpdate struct {
	CrewContentChange
	Seen string `json:"seen"`
}

type UnseenCrewChange struct {
	AssignmentID int64                `json:"assignmentId"`
	Trade        string               `json:"trade"`
	CrewName     string               `json:"crewName,omitempty"`
	StartsOn     string               `json:"startsOn"`
	Sections     []CrewContentSection `json:"sections"`
}

type crewContentScan struct {
	Known       CrewContent `json:"known"`
	Shown       CrewContent `json:"shown"`
	Now         CrewContent `json:"now"`
	SeenAt      *time.Time  `json:"seenAt"`
	Fingerprint string      `json:"fingerprint"`
}

type crewWithUnseenContent struct {
	UnseenCrewChange
	EndsOn string      `json:"endsOn"`
	Rework bool        `json:"rework"`
	Shown  CrewContent `json:"shown"`
	Now    CrewContent `json:"now"`
}

const (
	crewContentNow = `(SELECT jsonb_build_object('note', a.note, 'standards', a.work_standards::jsonb, 'outlets',
		CASE WHEN a.trade LIKE '%` + electricalTrade + `%' THEN COALESCE((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'space', o.space, 'kind', o.kind, 'quantity', o.quantity,
			'heightCm', o.height_cm, 'purpose', o.purpose, 'note', o.note) ORDER BY o.id) FROM case_outlets o WHERE o.case_id = a.case_id), '[]') ELSE '[]' END)::text)`

	crewWorkOpen = `(a.done_at IS NULL OR (a.rework_requested_at IS NOT NULL AND a.rework_done_at IS NULL AND a.done_confirmed_at IS NULL))`

	crewContentNotShown = `NOT EXISTS (SELECT 1 FROM crew_content_views v WHERE v.crew_assignment_id = a.id AND v.shown = ` + crewContentNow + `)`

	recordCrewContentShown = `INSERT INTO crew_content_views AS v (crew_assignment_id, case_id, known, shown)
		SELECT a.id, a.case_id, content.now, content.now
		FROM opened JOIN crew_assignments a ON a.id = opened.target_id CROSS JOIN LATERAL (SELECT ` + crewContentNow + ` AS now) content
		WHERE opened.kind = '` + string(ShareCrew) + `'
		ON CONFLICT (crew_assignment_id) DO UPDATE SET known = CASE WHEN v.known = '' THEN excluded.known ELSE v.known END, shown = excluded.shown,
			changes_seen_at = CASE WHEN v.shown <> '' THEN ? END
		WHERE v.shown <> excluded.shown`
)

var (
	crewContentColumn = `(SELECT json_build_object('known', v.known::json, 'shown', v.shown::json, 'now', content.now::json, 'seenAt', v.changes_seen_at, 'fingerprint', ` + fingerprintOf(`content.now`) + `)::text
		FROM crew_content_views v CROSS JOIN LATERAL (SELECT ` + crewContentNow + ` AS now) content
		WHERE v.crew_assignment_id = a.id AND v.shown <> '' AND ` + crewWorkOpen + ` AND c.archived_at IS NULL AND c.accepted_at IS NULL)`

	unseenCrewContentColumn = `
	CASE WHEN archived_at IS NULL AND accepted_at IS NULL THEN (
		SELECT json_agg(json_build_object('assignmentId', a.id, 'trade', a.trade, 'crewName', a.crew_name, 'startsOn', a.starts_on, 'endsOn', a.ends_on, 'rework', a.done_at IS NOT NULL,
			'shown', v.shown::json, 'now', content.now::json) ORDER BY a.starts_on, a.id)
		FROM crew_content_views v JOIN crew_assignments a ON a.id = v.crew_assignment_id CROSS JOIN LATERAL (SELECT ` + crewContentNow + ` AS now) content
		WHERE v.case_id = cases.id AND v.shown <> '' AND v.shown <> content.now AND ` + crewWorkOpen + `)
	END`
)

func changeBetween[T any](before, after T) *BeforeAfter[T] {
	if reflect.DeepEqual(before, after) {
		return nil
	}
	return &BeforeAfter[T]{Before: before, After: after}
}

func (before CrewContent) changeTo(after CrewContent, trade string) *CrewContentChange {
	change := CrewContentChange{Note: changeBetween(before.Note, after.Note)}
	if !sameLines(before.Standards, after.Standards) {
		change.Standards = &BeforeAfter[[]string]{Before: before.Standards, After: after.Standards}
	}
	if domain.SameTrade(trade, electricalTrade) {
		change.Outlets = changeBetween(before.Outlets, after.Outlets)
	}
	if len(change.sections()) == 0 {
		return nil
	}
	return &change
}

func sameLines(a, b []string) bool {
	return slices.Equal(slices.Sorted(slices.Values(a)), slices.Sorted(slices.Values(b)))
}

func (change CrewContentChange) sections() []CrewContentSection {
	sections := []CrewContentSection{}
	if change.Standards != nil {
		sections = append(sections, CrewSectionStandards)
	}
	if change.Note != nil {
		sections = append(sections, CrewSectionNote)
	}
	if change.Outlets != nil {
		sections = append(sections, CrewSectionOutlets)
	}
	return sections
}

func (a *CrewAssignment) setContentChanges(raw sql.NullString) error {
	if !raw.Valid {
		return nil
	}
	var scan crewContentScan
	if err := json.Unmarshal([]byte(raw.String), &scan); err != nil {
		return fmt.Errorf("decode crew content: %w", err)
	}
	a.ContentChange = scan.Shown.changeTo(scan.Now, a.Trade)
	a.ContentSeenAt = scan.SeenAt
	if change := scan.Known.changeTo(scan.Now, a.Trade); change != nil {
		a.crewUpdate = &CrewContentUpdate{CrewContentChange: *change, Seen: scan.Fingerprint}
	}
	return nil
}

func (a *CrewAssignment) CrewUpdate() *CrewContentUpdate {
	return a.crewUpdate
}

func (s *Store) MarkCrewContentSeen(ctx context.Context, assignmentID int64, seen string) error {
	result, err := s.db.ExecContext(ctx,
		`UPDATE crew_content_views v SET known = content.now, shown = content.now, changes_seen_at = CASE WHEN v.shown = content.now THEN v.changes_seen_at ELSE ? END
		 FROM crew_assignments a CROSS JOIN LATERAL (SELECT `+crewContentNow+` AS now) content
		 WHERE a.id = ? AND v.crew_assignment_id = a.id AND `+fingerprintOf(`content.now`)+` = ?`, s.timestamp(), assignmentID, strings.TrimSpace(seen))
	if err != nil {
		return fmt.Errorf("mark crew content seen: %w", err)
	}
	if updated, err := result.RowsAffected(); err != nil || updated == 0 {
		return fmt.Errorf("%w: crew content changed since the page was opened", ErrContentChanged)
	}
	return nil
}

func forgetContentOfReplacedCrew(ctx context.Context, tx *Tx, id int64, crewName string, to CrewDates) error {
	_, err := tx.ExecContext(ctx,
		`UPDATE crew_content_views v SET known = '', shown = '', changes_seen_at = NULL
		 FROM crew_assignments a WHERE v.crew_assignment_id = a.id AND a.id = ? AND `+crewReplaced, id, crewName, to.StartsOn, to.EndsOn)
	if err != nil {
		return fmt.Errorf("forget content of replaced crew: %w", err)
	}
	return nil
}

func fillCrewContentViews(ctx context.Context, db *DB) error {
	_, err := db.ExecContext(ctx,
		`INSERT INTO crew_content_views (crew_assignment_id, case_id, known, shown)
		 SELECT a.id, a.case_id, content.now, content.now FROM crew_assignments a CROSS JOIN LATERAL (SELECT `+crewContentNow+` AS now) content
		 WHERE EXISTS (SELECT 1 FROM share_links l WHERE l.kind = ? AND l.target_id = a.id AND l.first_opened_at IS NOT NULL)
		   AND NOT EXISTS (SELECT 1 FROM crew_content_views v WHERE v.crew_assignment_id = a.id)
		 ON CONFLICT (crew_assignment_id) DO NOTHING`, ShareCrew)
	if err != nil {
		return fmt.Errorf("fill crew content views: %w", err)
	}
	return nil
}

func unseenCrewChanges(raw sql.NullString, today string) ([]UnseenCrewChange, error) {
	if !raw.Valid || raw.String == "" {
		return nil, nil
	}
	var crews []crewWithUnseenContent
	if err := json.Unmarshal([]byte(raw.String), &crews); err != nil {
		return nil, fmt.Errorf("decode unseen crew changes: %w", err)
	}
	unseen := []UnseenCrewChange{}
	for _, crew := range crews {
		change := crew.Shown.changeTo(crew.Now, crew.Trade)
		if change == nil || !crewNeedsReminder(crew.StartsOn, crew.EndsOn, crew.Rework, today) {
			continue
		}
		crew.Sections = change.sections()
		unseen = append(unseen, crew.UnseenCrewChange)
	}
	return unseen, nil
}

func crewNeedsReminder(startsOn, endsOn string, rework bool, today string) bool {
	return startsOn <= shiftDate(today, CrewReadinessWithinDays) && (rework || endsOn >= shiftDate(today, -overdueCrewReportDays))
}
