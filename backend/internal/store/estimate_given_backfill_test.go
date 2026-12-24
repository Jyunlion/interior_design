package store_test

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestEstimatesSentBeforeTheColumnExistedStayGiven(t *testing.T) {
	ctx := context.Background()
	url := storetest.SchemaURL(t)
	photos, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	open := func() *store.Store {
		opened, err := store.Open(ctx, url, photos)
		if err != nil {
			t.Fatal(err)
		}
		return opened
	}
	_ = open().Close()
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if _, err := db.ExecContext(ctx, storetest.StartOfOlderServer+`
		ALTER TABLE case_estimates DROP COLUMN given_at;
		INSERT INTO cases (id, name, created_at, updated_at) VALUES (1, '王宅', '', '');
		INSERT INTO case_estimates (id, case_id, version, status, level, created_at, updated_at, sent_at) VALUES
			(1, 1, 1, 'sent', 'standard', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z'),
			(2, 1, 2, 'draft', 'standard', '2026-12-03T00:00:00Z', '2026-12-03T00:00:00Z', NULL)`); err != nil {
		t.Fatal(err)
	}
	_ = open().Close()
	if _, err := db.ExecContext(ctx, `UPDATE case_estimates SET status = 'sent', sent_at = '2026-12-04T00:00:00Z' WHERE id = 2`); err != nil {
		t.Fatal(err)
	}
	reopened := open()
	defer func() { _ = reopened.Close() }()
	for id, given := range map[int64]bool{1: true, 2: false} {
		estimate, err := reopened.GetEstimate(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		if (estimate.GivenAt != nil) != given {
			t.Errorf("estimate %d given at %v, want given %v", id, estimate.GivenAt, given)
		}
	}
}
