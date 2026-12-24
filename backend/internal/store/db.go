package store

import (
	"context"
	"database/sql"
	"errors"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
)

type conn interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
	BeginTx(ctx context.Context, opts *sql.TxOptions) (*Tx, error)
	Close() error
}

var ErrReadSnapshot = errors.New("write attempted inside a read snapshot")

type DB struct {
	*sql.DB
}

type snapshotConn struct {
	*Tx
}

func (snapshotConn) BeginTx(context.Context, *sql.TxOptions) (*Tx, error) {
	return nil, ErrReadSnapshot
}

func (snapshotConn) Close() error {
	return nil
}

type sampleConn struct {
	*Tx
}

func (c sampleConn) BeginTx(context.Context, *sql.TxOptions) (*Tx, error) {
	return c.Tx, nil
}

func (sampleConn) Close() error {
	return nil
}

type Tx struct {
	*sql.Tx
	forSample  bool
	unprepared bool
}

func (t *Tx) Commit() error {
	if t.forSample {
		return nil
	}
	return t.Tx.Commit()
}

func (t *Tx) Rollback() error {
	if t.forSample {
		return nil
	}
	return t.Tx.Rollback()
}

func (d *DB) ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error) {
	return d.DB.ExecContext(ctx, rebind(query), args...)
}

func (d *DB) QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error) {
	return d.DB.QueryContext(ctx, rebind(query), args...)
}

func (d *DB) QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row {
	return d.DB.QueryRowContext(ctx, rebind(query), args...)
}

func (d *DB) BeginTx(ctx context.Context, opts *sql.TxOptions) (*Tx, error) {
	tx, err := d.DB.BeginTx(ctx, opts)
	if err != nil {
		return nil, err
	}
	return &Tx{Tx: tx}, nil
}

func (t *Tx) oneTrip(args []any) []any {
	if !t.forSample && !t.unprepared {
		return args
	}
	return append([]any{pgx.QueryExecModeExec}, args...)
}

func (t *Tx) ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error) {
	return t.Tx.ExecContext(ctx, rebind(query), t.oneTrip(args)...)
}

func (t *Tx) QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error) {
	return t.Tx.QueryContext(ctx, rebind(query), t.oneTrip(args)...)
}

func (t *Tx) QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row {
	return t.Tx.QueryRowContext(ctx, rebind(query), t.oneTrip(args)...)
}

func rebind(query string) string {
	if !strings.Contains(query, "?") {
		return query
	}
	var builder strings.Builder
	builder.Grow(len(query) + 8)
	position := 0
	for _, char := range query {
		if char == '?' {
			position++
			builder.WriteByte('$')
			builder.WriteString(strconv.Itoa(position))
			continue
		}
		builder.WriteRune(char)
	}
	return builder.String()
}
