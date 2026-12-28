package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewDates struct {
	StartsOn string `json:"startsOn"`
	EndsOn   string `json:"endsOn"`
}

func (dates CrewDates) shortText() string {
	startsOn, endsOn := monthDay(dates.StartsOn), monthDay(dates.EndsOn)
	if startsOn == endsOn {
		return startsOn
	}
	return startsOn + "～" + endsOn
}

func monthDay(isoDate string) string {
	day, err := time.Parse(time.DateOnly, isoDate)
	if err != nil {
		return isoDate
	}
	return day.Format("1/2")
}

const (
	crewDateChangeColumns = `a.known_starts_on, a.known_ends_on, a.known_confirmed, a.dates_changed_at, a.dates_seen_at`

	confirmCurrentDates = `known_starts_on = starts_on, known_ends_on = ends_on, known_confirmed = TRUE, dates_changed_at = NULL, dates_seen_at = ?`

	crewLastHeard = `LEFT JOIN LATERAL (
		SELECT heard.starts_on, heard.ends_on, heard.at FROM (
			SELECT a.starts_on, a.ends_on, a.dates_seen_at AS at WHERE a.dates_seen_at IS NOT NULL
			UNION ALL SELECT d.starts_on, d.ends_on, d.sent_at FROM crew_date_sends d WHERE d.crew_assignment_id = a.id AND d.sent_at >= COALESCE(a.dates_changed_at, '')
		) heard ORDER BY heard.at DESC LIMIT 1) heard ON TRUE`

	unseenCrewVisit = `a.dates_seen_at IS NULL AND a.done_at IS NULL AND a.ends_on >= ? AND a.case_id IN (SELECT id FROM cases WHERE archived_at IS NULL) AND ` + crewContactMatch
)

type crewDateChangeScan struct {
	known          CrewDates
	knownConfirmed bool
	changedAt      sql.NullString
	seenAt         sql.NullString
}

func (scan *crewDateChangeScan) targets() []any {
	return []any{&scan.known.StartsOn, &scan.known.EndsOn, &scan.knownConfirmed, &scan.changedAt, &scan.seenAt}
}

func (scan *crewDateChangeScan) seen() *time.Time {
	return parseTime(scan.seenAt)
}

func (scan crewDateChangeScan) shownBy(calendar domain.WorkCalendar, sundayWork bool) *crewDateChangeScan {
	if scan.known.StartsOn != "" {
		scan.known.StartsOn = calendar.CrewEntersOn(scan.known.StartsOn, scan.known.EndsOn, sundayWork)
	}
	return &scan
}

func (scan *crewDateChangeScan) pendingFrom(current CrewDates, settled bool) *CrewDates {
	if settled || !scan.changedAt.Valid || scan.known.StartsOn == "" {
		return nil
	}
	if scan.known == current && !scan.knownConfirmed {
		return nil
	}
	known := scan.known
	return &known
}

func (s *Store) keepShownStart(ctx context.Context, tx *Tx, id int64, startsOn string) error {
	var shown string
	err := tx.QueryRowContext(ctx, `SELECT CAST(`+crewEntryDayOf("a")+` AS TEXT) FROM crew_assignments a WHERE a.id = ?`, id).Scan(scanEntryDay(&shown))
	if err != nil {
		return notFoundIfNoRows(err)
	}
	if shown != startsOn {
		return nil
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE crew_assignments SET starts_on = ?, known_starts_on = CASE WHEN known_starts_on = starts_on THEN ? ELSE known_starts_on END WHERE id = ? AND starts_on <> ?`,
		shown, shown, id, shown); err != nil {
		return fmt.Errorf("keep shown crew start: %w", err)
	}
	return nil
}

func moveCrewDates(ctx context.Context, tx *Tx, id int64, to CrewDates, now string) error {
	var same bool
	if err := tx.QueryRowContext(ctx, `SELECT starts_on = ? AND ends_on = ? FROM crew_assignments WHERE id = ?`, to.StartsOn, to.EndsOn, id).Scan(&same); err != nil {
		return notFoundIfNoRows(err)
	}
	if same {
		return nil
	}
	return keepHeardDates(ctx, tx, id, now)
}

func keepHeardDates(ctx context.Context, tx *Tx, id int64, now string) error {
	_, err := tx.ExecContext(ctx,
		`UPDATE crew_assignments changed SET
		   known_starts_on = COALESCE(heard.starts_on, changed.known_starts_on), known_ends_on = COALESCE(heard.ends_on, changed.known_ends_on),
		   known_confirmed = (a.confirmed_at IS NOT NULL AND a.confirmed_by = '') OR changed.known_confirmed AND (heard.at IS NULL OR (changed.known_starts_on = heard.starts_on AND changed.known_ends_on = heard.ends_on)),
		   dates_changed_at = ?, dates_seen_at = NULL
		 FROM crew_assignments a `+crewLastHeard+`
		 WHERE changed.id = a.id AND a.id = ?`, now, id)
	if err != nil {
		return fmt.Errorf("keep heard crew dates: %w", err)
	}
	return nil
}
