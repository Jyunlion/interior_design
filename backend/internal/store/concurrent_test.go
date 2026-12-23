package store

import (
	"context"
	"errors"
	"slices"
	"sync/atomic"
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

func TestTogetherLeavesConnectionsForOtherRequests(t *testing.T) {
	s := &Store{db: &DB{}}
	var running, peak atomic.Int64
	reads := make([]func(context.Context) error, 3*maxConns)
	for i := range reads {
		reads[i] = func(context.Context) error {
			now := running.Add(1)
			for seen := peak.Load(); now > seen && !peak.CompareAndSwap(seen, now); seen = peak.Load() {
			}
			time.Sleep(5 * time.Millisecond)
			running.Add(-1)
			return nil
		}
	}
	if err := s.Together(context.Background(), reads...); err != nil {
		t.Fatal(err)
	}
	if got := peak.Load(); got < 2 || got > maxViewReadsAtOnce || maxViewReadsAtOnce >= maxConns {
		t.Fatalf("ran %d reads at once, limit %d of %d connections", got, maxViewReadsAtOnce, maxConns)
	}
}

func TestReadsBesideOthersDoNotWidenAnyFurther(t *testing.T) {
	s := &Store{db: &DB{}}
	var running, peak atomic.Int64
	read := func(context.Context) error {
		now := running.Add(1)
		for seen := peak.Load(); now > seen && !peak.CompareAndSwap(seen, now); seen = peak.Load() {
		}
		time.Sleep(5 * time.Millisecond)
		running.Add(-1)
		return nil
	}
	listTab := func(ctx context.Context) error {
		return s.TogetherWithMain(ctx, func(ctx context.Context) error { return s.togetherUnlessBesideOthers(ctx, read, read, read, read) }, read)
	}
	if err := listTab(context.Background()); err != nil {
		t.Fatal(err)
	}
	if alone := peak.Swap(0); alone < 3 {
		t.Fatalf("a page of its own ran %d reads at once, want its main list read in parallel", alone)
	}
	if err := s.Together(context.Background(), listTab, listTab, listTab, listTab, listTab, listTab); err != nil {
		t.Fatal(err)
	}
	if nested := peak.Load(); nested > maxViewReadsAtOnce {
		t.Fatalf("lists read beside each other ran %d reads at once, limit %d", nested, maxViewReadsAtOnce)
	}
}
