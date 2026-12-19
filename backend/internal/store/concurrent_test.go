package store

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"
)

func TestConcurrentlyOverlapsStepsOnThePool(t *testing.T) {
	s := &Store{db: &DB{}}
	first, second := make(chan struct{}), make(chan struct{})
	waitFor := func(mine, other chan struct{}) func(context.Context) error {
		return func(context.Context) error {
			close(mine)
			select {
			case <-other:
				return nil
			case <-time.After(5 * time.Second):
				return errors.New("steps did not overlap")
			}
		}
	}
	if err := s.concurrently(context.Background(), waitFor(first, second), waitFor(second, first)); err != nil {
		t.Fatal(err)
	}
}

func TestConcurrentlyRunsStepsInOrderInsideASnapshot(t *testing.T) {
	s := &Store{db: snapshotConn{}}
	order := []int{}
	step := func(n int) func(context.Context) error {
		return func(context.Context) error {
			order = append(order, n)
			return nil
		}
	}
	if err := s.concurrently(context.Background(), step(1), step(2), step(3)); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(order, []int{1, 2, 3}) {
		t.Fatalf("snapshot steps must run one by one on its single connection, ran %v", order)
	}
}

func TestConcurrentlyReturnsTheFirstError(t *testing.T) {
	failure := errors.New("boom")
	for _, s := range []*Store{{db: &DB{}}, {db: snapshotConn{}}} {
		err := s.concurrently(context.Background(),
			func(context.Context) error { return nil },
			func(context.Context) error { return failure })
		if !errors.Is(err, failure) {
			t.Fatalf("got %v, want %v", err, failure)
		}
	}
}
