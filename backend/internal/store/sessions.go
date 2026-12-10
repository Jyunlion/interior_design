package store

import (
	"context"
	"errors"
	"fmt"
	"time"
)

const SessionLifetime = 30 * 24 * time.Hour

func (s *Store) CreateSession(ctx context.Context) (string, error) {
	token, err := randomToken()
	if err != nil {
		return "", err
	}
	now := s.Now()
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO sessions (token, created_at, expires_at) VALUES (?, ?, ?)`,
		token, formatTime(now), formatTime(now.Add(SessionLifetime)))
	if err != nil {
		return "", fmt.Errorf("insert session: %w", err)
	}
	return token, nil
}

func (s *Store) SessionValid(ctx context.Context, token string) (bool, error) {
	var expiresAt string
	err := s.db.QueryRowContext(ctx, `SELECT expires_at FROM sessions WHERE token = ?`, token).Scan(&expiresAt)
	if err != nil {
		if errors.Is(notFoundIfNoRows(err), ErrNotFound) {
			return false, nil
		}
		return false, fmt.Errorf("query session: %w", err)
	}
	return s.Now().Before(mustParseTime(expiresAt)), nil
}

func (s *Store) DeleteSession(ctx context.Context, token string) error {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM sessions WHERE token = ?`, token); err != nil {
		return fmt.Errorf("delete session: %w", err)
	}
	return nil
}

func (s *Store) DeleteAllSessions(ctx context.Context) error {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM sessions`); err != nil {
		return fmt.Errorf("delete all sessions: %w", err)
	}
	return nil
}
