package store

import (
	"context"

	"golang.org/x/sync/errgroup"
)

const (
	noConcurrencyLimit = -1
	maxViewReadsAtOnce = 5
)

func (s *Store) Together(ctx context.Context, reads ...func(context.Context) error) error {
	return s.concurrentlyUpTo(ctx, maxViewReadsAtOnce, reads...)
}

func (s *Store) concurrently(ctx context.Context, steps ...func(context.Context) error) error {
	return s.concurrentlyUpTo(ctx, noConcurrencyLimit, steps...)
}

func (s *Store) concurrentlyUpTo(ctx context.Context, limit int, steps ...func(context.Context) error) error {
	if _, pooled := s.db.(*DB); !pooled {
		for _, step := range steps {
			if err := step(ctx); err != nil {
				return err
			}
		}
		return nil
	}
	group, groupCtx := errgroup.WithContext(ctx)
	group.SetLimit(limit)
	for _, step := range steps {
		group.Go(func() error { return step(groupCtx) })
	}
	return group.Wait()
}
