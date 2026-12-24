package store

import (
	"context"
	"crypto/pbkdf2"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"sync"
	"time"
)

const SessionLifetime = 30 * 24 * time.Hour

const (
	passwordMarkBytes  = 2
	passwordMarkRounds = 10_000
)

var knownPasswordMarks sync.Map

func passwordMark(password string) (string, error) {
	if known, ok := knownPasswordMarks.Load(password); ok {
		return known.(string), nil
	}
	key, err := pbkdf2.Key(sha256.New, password, []byte("session password mark"), passwordMarkRounds, passwordMarkBytes)
	if err != nil {
		return "", fmt.Errorf("derive session password mark: %w", err)
	}
	mark := hex.EncodeToString(key)
	knownPasswordMarks.Store(password, mark)
	return mark, nil
}

func (s *Store) CreateSession(ctx context.Context, password string) (string, error) {
	token, err := randomToken()
	if err != nil {
		return "", err
	}
	mark, err := passwordMark(password)
	if err != nil {
		return "", err
	}
	now := s.Now()
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO sessions (token, created_at, expires_at, password_mark) VALUES (?, ?, ?, ?)`,
		token, formatTime(now), formatTime(now.Add(SessionLifetime)), mark)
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
	current, err := passwordMark(password)
	if err != nil {
		return false, err
	}
	if mark != "" && mark != current {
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
