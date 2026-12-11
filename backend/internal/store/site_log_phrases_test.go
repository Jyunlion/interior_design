package store_test

import (
	"context"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestSiteLogPhraseDefaultsAreSeededOnlyOnce(t *testing.T) {
	ctx := context.Background()
	url := storetest.SchemaURL(t)
	photos, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatalf("photo dir: %v", err)
	}
	open := func() *store.Store {
		dataStore, err := store.Open(ctx, url, photos)
		if err != nil {
			t.Fatalf("open store: %v", err)
		}
		return dataStore
	}

	first := open()
	phrases, err := first.ListSiteLogPhrases(ctx)
	if err != nil || len(phrases) == 0 {
		t.Fatalf("defaults = %v, %v", phrases, err)
	}
	for _, phrase := range phrases {
		if err := first.DeleteSiteLogPhrase(ctx, phrase.ID); err != nil {
			t.Fatalf("delete: %v", err)
		}
	}
	_ = first.Close()

	second := open()
	defer func() { _ = second.Close() }()
	phrases, err = second.ListSiteLogPhrases(ctx)
	if err != nil || len(phrases) != 0 {
		t.Fatalf("restart must not bring deleted defaults back: %v, %v", phrases, err)
	}
}
