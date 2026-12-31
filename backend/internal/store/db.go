package store

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"errors"
	"fmt"
	"slices"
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
	waiting    []statement
	failure    error
	discarded  []string
}

func (t *Tx) later(query string, args ...any) {
	t.waiting = append(t.waiting, statement{query: query, args: args})
}

func (t *Tx) flush(ctx context.Context) error {
	if t.failure != nil || len(t.waiting) == 0 {
		return t.failure
	}
	writes := t.waiting
	t.waiting = nil
	if err := t.execTogether(ctx, writes); err != nil {
		t.failure = fmt.Errorf("save changes: %w", err)
	}
	return t.failure
}

func (t *Tx) Commit() error {
	if t.forSample {
		return nil
	}
	if t.failure != nil {
		return t.failure
	}
	if len(t.waiting) > 0 {
		return errors.New("commit before the waiting writes were sent")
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
	if err := t.flush(ctx); err != nil {
		return nil, err
	}
	return t.Tx.ExecContext(ctx, rebind(query), t.oneTrip(args)...)
}

func (t *Tx) QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error) {
	if err := t.flush(ctx); err != nil {
		return nil, err
	}
	return t.Tx.QueryContext(ctx, rebind(query), t.oneTrip(args)...)
}

func (t *Tx) QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row {
	_ = t.flush(ctx)
	return t.Tx.QueryRowContext(ctx, rebind(query), t.oneTrip(args)...)
}

type statement struct {
	query string
	args  []any
}

func (t *Tx) execTogether(ctx context.Context, statements []statement) error {
	if err := t.flush(ctx); err != nil {
		return err
	}
	queries, args := make([]string, len(statements)), []any{pgx.QueryExecModeSimpleProtocol}
	for i, each := range statements {
		if slices.ContainsFunc(each.args, hasNullCharacter) {
			return errNullCharacter
		}
		queries[i], args = each.query, append(args, each.args...)
	}
	_, err := t.Tx.ExecContext(ctx, rebind(strings.Join(queries, ";\n")), args...)
	return err
}

func hasNullCharacter(arg any) bool {
	if texts, ok := arg.([]string); ok {
		return slices.ContainsFunc(texts, func(text string) bool { return strings.ContainsRune(text, 0) })
	}
	value, err := driver.DefaultParameterConverter.ConvertValue(arg)
	if err != nil {
		return false
	}
	text, ok := value.(string)
	return ok && strings.ContainsRune(text, 0)
}

func addRows(ctx context.Context, tx *Tx, label, into, row string, rows [][]any) ([]int64, error) {
	return addRowsReturning(ctx, tx, label, into, row, "id", rows)
}

func addRowsReturning(ctx context.Context, tx *Tx, label, into, row, returned string, rows [][]any) ([]int64, error) {
	if len(rows) == 0 {
		return nil, nil
	}
	args := []any{}
	for _, values := range rows {
		args = append(args, values...)
	}
	inserted, err := tx.QueryContext(ctx, `INSERT INTO `+into+` VALUES `+strings.TrimPrefix(strings.Repeat(`, `+row, len(rows)), ", ")+` RETURNING `+returned, args...)
	if err != nil {
		return nil, fmt.Errorf("insert %s: %w", label, err)
	}
	ids, err := collectIDs(inserted)
	if err != nil {
		return nil, fmt.Errorf("insert %s: %w", label, err)
	}
	return ids, nil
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
