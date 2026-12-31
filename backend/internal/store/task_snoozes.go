package store

import (
	"context"
	"fmt"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxSnoozeKeyRunes         = 40
	maxSnoozeFingerprintRunes = 500
	maxSnoozeDays             = 14
)

var snoozeUntilTomorrowOnly = map[string]bool{"delayRisk": true, "payables": true, "crewReadiness": true, "drawingUpdates": true, "selectionsToOrder": true, "crewResults": true, "workOrders": true,
	"overduePayments": true, "transferReports": true, "clientLate": true, "crewRequests": true, "todos": true, "crewWeek": true, "crewReschedules": true, "crewDatesUntold": true, "standInAnswers": true, "samplesDue": true, "crewFixes": true, "archivedReplies": true}

var neverSnoozed = map[string]bool{"crewIssuesWaiting": true, "crewChangeDrafts": true}

type TaskSnooze struct {
	TaskKey     string `json:"taskKey"`
	Fingerprint string `json:"fingerprint"`
	Until       string `json:"until"`
}

type TaskSnoozeInput struct {
	TaskKey     string `json:"taskKey"`
	Fingerprint string `json:"fingerprint"`
	Until       string `json:"until"`
}

type TaskSnoozeClearInput struct {
	TaskKey     string `json:"taskKey"`
	Fingerprint string `json:"fingerprint"`
}

func (s *Store) snoozeToday() time.Time {
	now := s.Now().In(domain.Taipei)
	return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
}

func (s *Store) ListTaskSnoozes(ctx context.Context) ([]TaskSnooze, error) {
	today := s.snoozeToday().Format(time.DateOnly)
	rows, err := s.db.QueryContext(ctx,
		`SELECT task_key, fingerprint, until_on FROM task_snoozes WHERE until_on > ? ORDER BY until_on, task_key, fingerprint`, today)
	if err != nil {
		return nil, fmt.Errorf("list task snoozes: %w", err)
	}
	defer func() { _ = rows.Close() }()
	snoozes := []TaskSnooze{}
	for rows.Next() {
		var snooze TaskSnooze
		if err := rows.Scan(&snooze.TaskKey, &snooze.Fingerprint, &snooze.Until); err != nil {
			return nil, fmt.Errorf("scan task snooze: %w", err)
		}
		snoozes = append(snoozes, snooze)
	}
	return snoozes, rows.Err()
}

func (s *Store) SnoozeTask(ctx context.Context, input TaskSnoozeInput) error {
	if err := validateSnoozeTarget(input.TaskKey, input.Fingerprint); err != nil {
		return err
	}
	if neverSnoozed[input.TaskKey] {
		return fmt.Errorf("%w: a task a stopped crew waits on cannot be snoozed", ErrInvalid)
	}
	today := s.snoozeToday()
	until, err := time.Parse(time.DateOnly, input.Until)
	if err != nil {
		return fmt.Errorf("%w: until must be a date", ErrInvalid)
	}
	if !until.After(today) || until.After(today.AddDate(0, 0, maxSnoozeDays)) {
		return fmt.Errorf("%w: until must be within the next %d days", ErrInvalid, maxSnoozeDays)
	}
	if snoozeUntilTomorrowOnly[input.TaskKey] && until.After(today.AddDate(0, 0, 1)) {
		return fmt.Errorf("%w: this task can only be snoozed until tomorrow", ErrInvalid)
	}
	if _, err := s.db.ExecContext(ctx, `DELETE FROM task_snoozes WHERE until_on <= ?`, today.Format(time.DateOnly)); err != nil {
		return fmt.Errorf("prune task snoozes: %w", err)
	}
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO task_snoozes (task_key, fingerprint, until_on, created_at) VALUES (?, ?, ?, ?)
		ON CONFLICT (task_key, fingerprint) DO UPDATE SET until_on = excluded.until_on`,
		input.TaskKey, input.Fingerprint, input.Until, s.timestamp())
	if err != nil {
		return fmt.Errorf("snooze task: %w", err)
	}
	return nil
}

func (s *Store) ClearTaskSnooze(ctx context.Context, input TaskSnoozeClearInput) error {
	if err := validateSnoozeTarget(input.TaskKey, input.Fingerprint); err != nil {
		return err
	}
	if _, err := s.db.ExecContext(ctx, `DELETE FROM task_snoozes WHERE task_key = ? AND fingerprint = ?`, input.TaskKey, input.Fingerprint); err != nil {
		return fmt.Errorf("clear task snooze: %w", err)
	}
	return nil
}

func validateSnoozeTarget(taskKey, fingerprint string) error {
	if taskKey == "" || utf8.RuneCountInString(taskKey) > maxSnoozeKeyRunes {
		return fmt.Errorf("%w: task key is required and must be short", ErrInvalid)
	}
	if fingerprint == "" || utf8.RuneCountInString(fingerprint) > maxSnoozeFingerprintRunes {
		return fmt.Errorf("%w: fingerprint is required and must be short", ErrInvalid)
	}
	return nil
}
