package store

import (
	"context"

	"golang.org/x/sync/errgroup"
)

const (
	noConcurrencyLimit     = -1
	maxViewReadsAtOnce     = 5
	maxReportReadsAtOnce   = 6
	maxFollowUpReadsAtOnce = 3
)

type besideOtherReadsKey struct{}

type readsAtOnceKey struct{}

func withReadsAtOnce(ctx context.Context, limit int) context.Context {
	return context.WithValue(ctx, readsAtOnceKey{}, limit)
}

func (s *Store) Together(ctx context.Context, reads ...func(context.Context) error) error {
	return s.concurrentlyUpTo(ctx, maxViewReadsAtOnce, reads...)
}

func (s *Store) TogetherWithMain(ctx context.Context, main func(context.Context) error, others ...func(context.Context) error) error {
	asWideAsCaller := func(groupCtx context.Context) error {
		return main(context.WithValue(groupCtx, besideOtherReadsKey{}, besideOtherReads(ctx)))
	}
	return s.togetherUnlessBesideOthers(ctx, append([]func(context.Context) error{asWideAsCaller}, others...)...)
}

func besideOtherReads(ctx context.Context) bool {
	beside, _ := ctx.Value(besideOtherReadsKey{}).(bool)
	return beside
}

func (s *Store) togetherUnlessBesideOthers(ctx context.Context, reads ...func(context.Context) error) error {
	if besideOtherReads(ctx) {
		return oneByOne(ctx, reads)
	}
	return s.Together(ctx, reads...)
}

func (s *Store) concurrently(ctx context.Context, steps ...func(context.Context) error) error {
	limit, limited := ctx.Value(readsAtOnceKey{}).(int)
	if !limited {
		limit = noConcurrencyLimit
	}
	return s.concurrentlyUpTo(ctx, limit, steps...)
}

func (s *Store) concurrentlyUpTo(ctx context.Context, limit int, steps ...func(context.Context) error) error {
	if _, pooled := s.db.(*DB); !pooled {
		return oneByOne(ctx, steps)
	}
	group, groupCtx := errgroup.WithContext(context.WithValue(ctx, besideOtherReadsKey{}, true))
	group.SetLimit(limit)
	for _, step := range steps {
		group.Go(func() error { return step(groupCtx) })
	}
	return group.Wait()
}

func oneByOne(ctx context.Context, steps []func(context.Context) error) error {
	for _, step := range steps {
		if err := step(ctx); err != nil {
			return err
		}
	}
	return nil
}

func readInto[T any](target *T, read func(context.Context) (T, error)) func(context.Context) error {
	return func(ctx context.Context) (err error) {
		*target, err = read(ctx)
		return err
	}
}

func readOf[T any](target *T, id int64, read func(context.Context, int64) (T, error)) func(context.Context) error {
	return readInto(target, func(ctx context.Context) (T, error) { return read(ctx, id) })
}

func (s *Store) caseExists(caseID int64) func(context.Context) error {
	return func(ctx context.Context) error {
		if s.writesOnly {
			return nil
		}
		_, err := s.GetCase(ctx, caseID)
		return err
	}
}

func listOfCase[T any](ctx context.Context, s *Store, caseID int64, list func(context.Context, caseScope) (byCase[T], error)) ([]T, error) {
	var listed byCase[T]
	err := s.TogetherWithMain(ctx,
		readInto(&listed, func(ctx context.Context) (byCase[T], error) { return list(ctx, oneCase(caseID)) }),
		s.caseExists(caseID))
	if err != nil {
		return nil, err
	}
	return listed.of(caseID), nil
}
