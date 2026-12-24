package store

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"time"
)

const SessionLifetime = 30 * 24 * time.Hour

const passwordMarkLength = 4

func passwordMark(password string) string {
	sum := sha256.Sum256([]byte("session password:" + password))
	return hex.EncodeToString(sum[:])[:passwordMarkLength]
}

func (s *Store) CreateSession(ctx context.Context, password string) (string, error) {
	token, err := randomToken()
	if err != nil {
		return "", err
	}
	now := s.Now()
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO sessions (token, created_at, expires_at, password_mark) VALUES (?, ?, ?, ?)`,
		token, formatTime(now), formatTime(now.Add(SessionLifetime)), passwordMark(password))
	if err != nil {
		return "", fmt.Errorf("insert session: %w", err)
	}
	return token, nil
}

func (s *Store) SessionValid(ctx context.Context, token, password string) (bool, error) {
	var expiresAt, mark string
	err := s.db.QueryRowContext(ctx, `SELECT expires_at, password_mark FROM sessions WHERE token = ?`, token).Scan(&expiresAt, &mark)
	if err != nil {
		if errors.Is(notFoundIfNoRows(err), ErrNotFound) {
			return false, nil
		}
		return false, fmt.Errorf("query session: %w", err)
	}
	if mark != "" && mark != passwordMark(password) {
		return false, nil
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
