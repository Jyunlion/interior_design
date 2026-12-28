package store

import (
	"context"
	"crypto/subtle"
	"database/sql"
	"errors"
	"fmt"
)

type CalendarFeedEntries struct {
	Crews       []CrewAssignment
	Cases       []Case
	Receivables []Receivable
	Retention   []RetentionReceivable
	Todos       []Todo

	Appointments []Appointment

	BillingReady []BillingReadyMilestone
	Deposits     []DepositDue
	DesignSteps  []DatedDesignStep
	Away         []AwayPeriod
}

func (s *Store) CalendarFeedToken(ctx context.Context) (string, error) {
	var token string
	err := s.db.QueryRowContext(ctx, `SELECT token FROM calendar_feed WHERE id = 1`).Scan(&token)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("get calendar feed: %w", err)
	}
	return token, nil
}

func (s *Store) RotateCalendarFeed(ctx context.Context) (string, error) {
	token, err := randomToken()
	if err != nil {
		return "", err
	}
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO calendar_feed (id, token, created_at) VALUES (1, ?, ?)
		 ON CONFLICT (id) DO UPDATE SET token = EXCLUDED.token, created_at = EXCLUDED.created_at`,
		token, s.timestamp())
	if err != nil {
		return "", fmt.Errorf("rotate calendar feed: %w", err)
	}
	return token, nil
}

func (s *Store) DisableCalendarFeed(ctx context.Context) error {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM calendar_feed WHERE id = 1`); err != nil {
		return fmt.Errorf("disable calendar feed: %w", err)
	}
	return nil
}

func (s *Store) CalendarFeedMatches(ctx context.Context, token string) (bool, error) {
	current, err := s.CalendarFeedToken(ctx)
	if err != nil || current == "" || token == "" {
		return false, err
	}
	return subtle.ConstantTimeCompare([]byte(current), []byte(token)) == 1, nil
}

func (s *Store) CalendarFeedEntries(ctx context.Context, from, to string) (CalendarFeedEntries, error) {
	var entries CalendarFeedEntries
	var err error
	if entries.Crews, err = s.queryCrewAssignments(ctx, `NOT c.is_sample AND c.archived_at IS NULL AND a.starts_on <= ? AND a.ends_on >= ?`, to, from); err != nil {
		return CalendarFeedEntries{}, err
	}
	if entries.Cases, err = s.activeCases(ctx); err != nil {
		return CalendarFeedEntries{}, err
	}
	if entries.Receivables, err = s.listReceivables(ctx, everyRealCase, s.Now()); err != nil {
		return CalendarFeedEntries{}, err
	}
	if entries.Retention, err = s.listPendingRetention(ctx, everyRealCase); err != nil {
		return CalendarFeedEntries{}, err
	}
	if entries.BillingReady, err = s.listBillingReady(ctx); err != nil {
		return CalendarFeedEntries{}, err
	}
	if entries.Deposits, err = s.listDepositsDue(ctx, true); err != nil {
		return CalendarFeedEntries{}, err
	}
	entries.Todos, err = s.queryTodos(ctx, `NOT c.is_sample AND c.archived_at IS NULL AND t.done_at IS NULL AND t.due_on <> '' AND t.due_on >= ? AND t.due_on <= ?`, from, to)
	if err != nil {
		return CalendarFeedEntries{}, err
	}
	if entries.DesignSteps, err = s.designStepsBetween(ctx, from, to); err != nil {
		return CalendarFeedEntries{}, err
	}
	if entries.Away, err = s.queryAwayPeriods(ctx, `WHERE starts_on <= ? AND ends_on >= ? ORDER BY starts_on, id`, to, from); err != nil {
		return CalendarFeedEntries{}, err
	}
	if entries.Appointments, err = s.ListVisitsBetween(ctx, from, to); err != nil {
		return CalendarFeedEntries{}, err
	}
	return entries, nil
}

func (s *Store) activeCases(ctx context.Context) ([]Case, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT `+caseColumns+` FROM `+realCases+` cases WHERE archived_at IS NULL ORDER BY id`)
	if err != nil {
		return nil, fmt.Errorf("list active cases: %w", err)
	}
	defer func() { _ = rows.Close() }()
	now := s.Now()
	cases := []Case{}
	for rows.Next() {
		c, err := scanCase(rows)
		if err != nil {
			return nil, fmt.Errorf("scan case: %w", err)
		}
		c.Warranty = warrantyOf(c, now)
		cases = append(cases, c)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate cases: %w", err)
	}
	return cases, nil
}
