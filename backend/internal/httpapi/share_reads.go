package httpapi

import (
	"context"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type viewRead = func(context.Context) error

func readInto[T any](target *T, read func(context.Context) (T, error)) viewRead {
	return func(ctx context.Context) error {
		value, err := read(ctx)
		*target = value
		return err
	}
}

func readByID[T any](target *T, id int64, read func(context.Context, int64) (T, error)) viewRead {
	return readInto(target, func(ctx context.Context) (T, error) { return read(ctx, id) })
}

func readForCrew[T any](target *T, assignment store.CrewAssignment, read func(context.Context, store.CrewAssignment) (T, error)) viewRead {
	return readInto(target, func(ctx context.Context) (T, error) { return read(ctx, assignment) })
}
