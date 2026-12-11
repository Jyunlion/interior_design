package store

import (
	"context"
	"sync/atomic"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
)

type queryCountKey struct{}

func WithQueryCount(ctx context.Context) (context.Context, func() int64) {
	count := &atomic.Int64{}
	return context.WithValue(ctx, queryCountKey{}, count), count.Load
}

type queryCountTracer struct{}

func (queryCountTracer) TraceQueryStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryStartData) context.Context {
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
