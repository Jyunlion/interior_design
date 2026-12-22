package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

type CrewDates struct {
	StartsOn string `json:"startsOn"`
	EndsOn   string `json:"endsOn"`
}

const (
	crewDateChangeColumns = `a.known_starts_on, a.known_ends_on, a.known_confirmed, a.dates_changed_at, a.dates_seen_at`

	confirmCurrentDates = `known_starts_on = starts_on, known_ends_on = ends_on, known_confirmed = TRUE, dates_changed_at = NULL, confirmed_standards = work_standards, dates_seen_at = ?`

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

func moveCrewDates(ctx context.Context, tx *Tx, id int64, to CrewDates, now string) error {
	_, err := tx.ExecContext(ctx,
		`UPDATE crew_assignments SET
		   known_starts_on = CASE WHEN NOT known_confirmed AND dates_seen_at IS NOT NULL THEN starts_on ELSE known_starts_on END,
		   known_ends_on = CASE WHEN NOT known_confirmed AND dates_seen_at IS NOT NULL THEN ends_on ELSE known_ends_on END,
		   dates_changed_at = ?, dates_seen_at = NULL
		 WHERE id = ? AND (starts_on <> ? OR ends_on <> ?)`, now, id, to.StartsOn, to.EndsOn)
	if err != nil {
		return fmt.Errorf("move crew dates: %w", err)
	}
	return nil
}

func forgetDatesOfReplacedCrew(ctx context.Context, tx *Tx, id int64, crewName string, to CrewDates) error {
	_, err := tx.ExecContext(ctx,
		`UPDATE crew_assignments SET known_starts_on = '', known_ends_on = '', known_confirmed = FALSE, confirmed_standards = '', dates_seen_at = NULL
		 WHERE id = ? AND crew_name <> '' AND crew_name <> ? AND (starts_on <> ? OR ends_on <> ?)`, id, crewName, to.StartsOn, to.EndsOn)
	if err != nil {
		return fmt.Errorf("forget dates of replaced crew: %w", err)
	}
	return nil
}
