package store

import (
	"context"

	"golang.org/x/sync/errgroup"
)

func (s *Store) concurrently(ctx context.Context, steps ...func(context.Context) error) error {
	if _, pooled := s.db.(*DB); !pooled {
		for _, step := range steps {
			if err := step(ctx); err != nil {
				return err
			}
		}
		return nil
	}
	group, groupCtx := errgroup.WithContext(ctx)
	for _, step := range steps {
		group.Go(func() error { return step(groupCtx) })
	}
	return group.Wait()
}
