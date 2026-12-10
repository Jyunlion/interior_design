package store

import (
	"context"
	"fmt"
	"time"
)

const (
	LoginFailureWindow = 15 * time.Minute
	LoginFailureLimit  = 5
)

func (s *Store) LoginRetryAt(ctx context.Context, clientIP string) (*time.Time, error) {
	windowStart := formatTime(s.Now().Add(-LoginFailureWindow))
	rows, err := s.db.QueryContext(ctx,
		`SELECT failed_at FROM login_failures WHERE client_ip = ? AND failed_at > ? ORDER BY failed_at DESC LIMIT ?`,
		clientIP, windowStart, LoginFailureLimit)
	if err != nil {
		return nil, fmt.Errorf("query login failures: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var failures []string
	for rows.Next() {
		var failedAt string
		if err := rows.Scan(&failedAt); err != nil {
			return nil, fmt.Errorf("scan login failure: %w", err)
		}
		failures = append(failures, failedAt)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate login failures: %w", err)
	}
	if len(failures) < LoginFailureLimit {
		return nil, nil
	}
	retryAt := mustParseTime(failures[len(failures)-1]).Add(LoginFailureWindow)
	return &retryAt, nil
}

func (s *Store) RecordLoginFailure(ctx context.Context, clientIP string) error {
	now := s.Now()
	if _, err := s.db.ExecContext(ctx,
		`DELETE FROM login_failures WHERE failed_at <= ?`, formatTime(now.Add(-LoginFailureWindow))); err != nil {
		return fmt.Errorf("prune login failures: %w", err)
	}
	if _, err := s.db.ExecContext(ctx,
		`INSERT INTO login_failures (client_ip, failed_at) VALUES (?, ?)`, clientIP, formatTime(now)); err != nil {
		return fmt.Errorf("insert login failure: %w", err)
	}
	return nil
}

func (s *Store) ClearLoginFailures(ctx context.Context, clientIP string) error {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM login_failures WHERE client_ip = ?`, clientIP); err != nil {
		return fmt.Errorf("clear login failures: %w", err)
	}
	return nil
}
