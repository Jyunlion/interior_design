package store_test

import (
	"context"
	"database/sql"
	"maps"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestDraftsFromBeforePricesHadDatesAreAsOldAsTheDraft(t *testing.T) {
	ctx := context.Background()
	url := storetest.SchemaURL(t)
	photos, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	reopen := func() *store.Store {
		opened, err := store.Open(ctx, url, photos)
		if err != nil {
			t.Fatal(err)
		}
		return opened
	}
	_ = reopen().Close()
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if _, err := db.ExecContext(ctx, `
		INSERT INTO cases (id, name, created_at, updated_at) VALUES (1, '王宅', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z');
		INSERT INTO quotes (id, case_id, version, status, total, created_at) VALUES (1, 1, 1, 'draft', 6000, '2026-12-05T00:00:00Z');
		INSERT INTO catalog_items (id, trade, name, unit, unit_price, unit_cost, updated_at) VALUES
			(1, '泥作', '貼磚', '坪', 5500, 3400, '2026-12-10T00:00:00Z'),
			(2, '木作', '衣櫃', '式', 900, 500, '2026-12-01T00:00:00Z');
		INSERT INTO line_items (owner_kind, owner_id, position, trade, name, unit, quantity_milli, unit_price, unit_cost, brand_model) VALUES
			('quote', 1, 0, '泥作', '貼磚', '坪', 1000, 5000, 3000, ''),
			('quote', 1, 1, '木作', '衣櫃', '式', 1000, 1000, 600, '')`); err != nil {
		t.Fatal(err)
	}
	upgraded := reopen()
	defer func() { _ = upgraded.Close() }()
	if _, err := upgraded.SendQuote(ctx, 1); err != nil {
		t.Fatal(err)
	}
	if got, want := idPairs(t, db, `SELECT id, unit_price FROM catalog_items`), map[int64]int64{1: 5500, 2: 1000}; !maps.Equal(got, want) {
		t.Errorf("library prices = %v, want %v", got, want)
	}
	if got, want := idPairs(t, db, `SELECT id, unit_cost FROM catalog_items`), map[int64]int64{1: 3400, 2: 600}; !maps.Equal(got, want) {
		t.Errorf("library costs = %v, want %v", got, want)
	}
}
