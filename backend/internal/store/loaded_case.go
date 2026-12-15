package store

import "context"

type loadedCaseKey struct{}

func WithLoadedCase(ctx context.Context, c Case) context.Context {
	return context.WithValue(ctx, loadedCaseKey{}, c)
}

func loadedCase(ctx context.Context, id int64) (Case, bool) {
	c, ok := ctx.Value(loadedCaseKey{}).(Case)
	return c, ok && c.ID == id
}
