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

const MaxConns = 10

func Open(ctx context.Context, databaseURL string, photos blob.Store) (*Store, error) {
	db, err := connect(databaseURL)
	if err != nil {
		return nil, err
	}
	if err := migrate(ctx, db); err != nil {
		_ = db.Close()
		return nil, err
	}
	return newStore(db, photos), nil
}

func OpenMigrated(databaseURL string, photos blob.Store) (*Store, error) {
	db, err := connect(databaseURL)
	if err != nil {
		return nil, err
	}
	return newStore(db, photos), nil
}

func connect(databaseURL string) (*DB, error) {
	if databaseURL == "" {
		return nil, errors.New("database URL is required")
	}
	db, err := sql.Open("pgx", withQueryCounting(databaseURL))
	if err != nil {
		return nil, fmt.Errorf("open postgres: %w", err)
	}
	limitConnections(db, MaxConns)
	db.SetConnMaxIdleTime(4 * time.Minute)
	return &DB{DB: db}, nil
}

func limitConnections(db *sql.DB, count int) {
	db.SetMaxOpenConns(count)
	db.SetMaxIdleConns(count)
}

func newStore(db *DB, photos blob.Store) *Store {
	return &Store{db: db, now: time.Now, photos: photos}
}

func migrate(ctx context.Context, db *DB) error {
	if _, err := db.DB.ExecContext(ctx, schema); err != nil {
		return fmt.Errorf("apply schema: %w", err)
	}
	if err := fillContentBaselines(ctx, db); err != nil {
		return err
	}
	if err := fillSentLists(ctx, db); err != nil {
		return err
	}
	return fillCrewContentViews(ctx, db)
}

func (s *Store) Close() error {
	return s.db.Close()
}

func (s *Store) LimitConnections(count int) {
	if pool, ok := s.db.(*DB); ok {
		limitConnections(pool.DB, count)
	}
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
	if err := read(s.readingIn(tx)); err != nil {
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
