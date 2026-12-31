package store

import (
	"context"
	"strings"
	"sync/atomic"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
)

type queryCountKey struct{}

func WithQueryCount(ctx context.Context) (context.Context, func() int64) {
	count := &atomic.Int64{}
	return context.WithValue(ctx, queryCountKey{}, count), count.Load
}

func withoutQueryCount(ctx context.Context) context.Context {
	return context.WithValue(ctx, queryCountKey{}, nil)
}

type writeWatchKey struct{}

type writeWatch struct {
	uncommitted atomic.Bool
	wrote       atomic.Bool
}

func WithWriteWatch(ctx context.Context) (context.Context, func() bool) {
	watch := &writeWatch{}
	return context.WithValue(ctx, writeWatchKey{}, watch), watch.wrote.Load
}

const (
	idleTransactionStatus = 'I'
	commitStatement       = "commit"
)

func (w *writeWatch) see(statement string, transactionStatus byte) {
	switch {
	case statement == commitStatement:
		if w.uncommitted.Swap(false) {
			w.wrote.Store(true)
		}
	case !changesRows(statement):
	case transactionStatus == idleTransactionStatus:
		w.wrote.Store(true)
	default:
		w.uncommitted.Store(true)
	}
}

func changesRows(statement string) bool {
	return strings.Contains(statement, "INSERT INTO") || strings.Contains(statement, "DELETE FROM") ||
		(strings.Contains(statement, "UPDATE ") && strings.Contains(statement, "SET "))
}

type queryCountTracer struct{}

func (queryCountTracer) TraceQueryStart(ctx context.Context, conn *pgx.Conn, query pgx.TraceQueryStartData) context.Context {
	if watch, ok := ctx.Value(writeWatchKey{}).(*writeWatch); ok {
		watch.see(query.SQL, conn.PgConn().TxStatus())
	}
	if count, ok := ctx.Value(queryCountKey{}).(*atomic.Int64); ok {
		count.Add(1)
	}
	return ctx
}

func (queryCountTracer) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func withQueryCounting(databaseURL string) string {
	config, err := pgx.ParseConfig(databaseURL)
	if err != nil {
		return databaseURL
	}
	config.Tracer = queryCountTracer{}
	return stdlib.RegisterConnConfig(config)
}
