package store

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/jackc/pgx/v5/pgconn"
)

//go:embed schema.sql
var schema string

func SchemaFingerprint() string {
	sum := sha256.Sum256([]byte(schema))
	return hex.EncodeToString(sum[:6])
}

var (
	ErrNotFound   = errors.New("not found")
	ErrWrongState = errors.New("wrong state")
	ErrInvalid    = errors.New("invalid input")

	ErrContentChanged = errors.New("content changed")
)

const (
	pgInvalidByteSequence = "22021"
	pgUntranslatableText  = "22P05"
)

func IsUnstorableText(err error) bool {
	var failure *pgconn.PgError
	return errors.As(err, &failure) && (failure.Code == pgInvalidByteSequence || failure.Code == pgUntranslatableText)
}

type Store struct {
	db     conn
	now    func() time.Time
	photos blob.Store
}

const maxConns = 10

func Open(ctx context.Context, databaseURL string, photos blob.Store) (*Store, error) {
	if databaseURL == "" {
		return nil, errors.New("database URL is required")
	}
	sqlDB, err := sql.Open("pgx", withQueryCounting(databaseURL))
	if err != nil {
		return nil, fmt.Errorf("open postgres: %w", err)
	}
	sqlDB.SetMaxOpenConns(maxConns)
	sqlDB.SetMaxIdleConns(maxConns)
	sqlDB.SetConnMaxIdleTime(4 * time.Minute)
	if _, err := sqlDB.ExecContext(ctx, schema); err != nil {
		_ = sqlDB.Close()
		return nil, fmt.Errorf("apply schema: %w", err)
	}
	db := &DB{DB: sqlDB}
	if err := fillContentBaselines(ctx, db); err != nil {
		_ = sqlDB.Close()
		return nil, err
	}
	if err := fillSentLists(ctx, db); err != nil {
		_ = sqlDB.Close()
		return nil, err
	}
	if err := fillCrewContentViews(ctx, db); err != nil {
		_ = sqlDB.Close()
		return nil, err
	}
	return &Store{db: db, now: time.Now, photos: photos}, nil
}

func (s *Store) Close() error {
	return s.db.Close()
}

func (s *Store) SetClock(now func() time.Time) {
	s.now = now
}

func (s *Store) Now() time.Time {
	return s.now().UTC()
}

func (s *Store) timestamp() string {
	return formatTime(s.Now())
}

func formatTime(t time.Time) string {
	return t.UTC().Format(time.RFC3339)
}

func parseTime(value sql.NullString) *time.Time {
	if !value.Valid || value.String == "" {
		return nil
	}
	parsed, err := time.Parse(time.RFC3339, value.String)
	if err != nil {
		return nil
	}
	return &parsed
}

func mustParseTime(value string) time.Time {
	parsed, err := time.Parse(time.RFC3339, value)
	if err != nil {
		return time.Time{}
	}
	return parsed
}

func randomToken() (string, error) {
	buf := make([]byte, shareTokenBytes)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("random token: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}

func (s *Store) ReadSnapshot(ctx context.Context, read func(*Store) error) error {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		return fmt.Errorf("begin read snapshot: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	if err := read(&Store{db: snapshotConn{Tx: tx}, now: s.now, photos: s.photos}); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("end read snapshot: %w", err)
	}
	return nil
}

func (s *Store) inTx(ctx context.Context, fn func(*Tx) error) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	if err := fn(tx); err != nil {
		_ = tx.Rollback()
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	return nil
}

func notFoundIfNoRows(err error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	return err
}

func boolToInt(value bool) int {
	if value {
		return 1
	}
	return 0
}
