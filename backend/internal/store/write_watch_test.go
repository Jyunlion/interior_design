package store_test

import (
	"context"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestWriteWatchSeesOnlySavedChanges(t *testing.T) {
	t.Parallel()
	s := storetest.Open(t)
	saved, err := s.CreateCase(t.Context(), store.NewCaseInput{CaseInput: store.CaseInput{Name: "林宅"}})
	if err != nil {
		t.Fatal(err)
	}
	steps := map[string]struct {
		do    func(context.Context) error
		wrote bool
		fails bool
	}{
		"read": {do: func(ctx context.Context) error { _, err := s.GetCase(ctx, saved.ID); return err }},
		"refused before": {do: func(ctx context.Context) error {
			_, err := s.CreateCase(ctx, store.NewCaseInput{CaseInput: store.CaseInput{}})
			return err
		}, fails: true},
		"written, undone": {do: func(ctx context.Context) error { return s.WriteLater(ctx, `SELECT 1 / 0`, newCase("李宅")) }, fails: true},
		"insert": {do: func(ctx context.Context) error {
			_, err := s.CreateCase(ctx, store.NewCaseInput{CaseInput: store.CaseInput{Name: "王宅"}})
			return err
		}, wrote: true},
		"alone, no commit": {do: func(ctx context.Context) error { return s.RecordLoginFailure(ctx, "203.0.113.9") }, wrote: true},
	}
	for name, step := range steps {
		ctx, wrote := store.WithWriteWatch(t.Context())
		if err := step.do(ctx); (err != nil) != step.fails {
			t.Errorf("%s: error %v", name, err)
		}
		if wrote() != step.wrote {
			t.Errorf("%s: wrote %v, want %v", name, wrote(), step.wrote)
		}
	}
}
