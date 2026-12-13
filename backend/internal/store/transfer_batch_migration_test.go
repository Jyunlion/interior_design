package store_test

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestSettlementTransferReportsBackfillSharedBatch(t *testing.T) {
	ctx := context.Background()
	url := storetest.SchemaURL(t)
	photos, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	first, err := store.Open(ctx, url, photos)
	if err != nil {
		t.Fatal(err)
	}
	_ = first.Close()
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	statements := []string{
		`INSERT INTO cases (name, created_at, updated_at) VALUES ('王宅', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`,
		`INSERT INTO payment_milestones (case_id, position, name, amount, requested_at) SELECT id, p, 'part', 100000, '2026-11-01T00:00:00Z' FROM cases, generate_series(0, 2) p`,
		`INSERT INTO payment_transfer_reports (milestone_id, amount, transferred_on, note, reported_by, reported_at)
		 SELECT id, 1000, '2026-12-09', '尾款', '王先生', '2026-12-10T02:00:00Z' FROM payment_milestones WHERE position < 2`,
		`INSERT INTO payment_transfer_reports (milestone_id, amount, transferred_on, note, reported_by, reported_at)
		 SELECT id, 500, '2026-12-08', '', '王先生', '2026-12-10T02:00:00Z' FROM payment_milestones WHERE position = 2`,
	}
	for _, statement := range statements {
		if _, err := db.ExecContext(ctx, statement); err != nil {
			t.Fatal(err)
		}
	}
	for range 2 {
		again, err := store.Open(ctx, url, photos)
		if err != nil {
			t.Fatal(err)
		}
		_ = again.Close()
	}
	var grouped, lone, distinct int
	if err := db.QueryRowContext(ctx,
		`SELECT COUNT(*) FILTER (WHERE batch_id IS NOT NULL AND amount = 1000), COUNT(*) FILTER (WHERE batch_id IS NULL AND amount = 500), COUNT(DISTINCT batch_id)
		 FROM payment_transfer_reports`).Scan(&grouped, &lone, &distinct); err != nil {
		t.Fatal(err)
	}
	if grouped != 2 || lone != 1 || distinct != 1 {
		t.Fatalf("grouped %d, lone %d, batches %d", grouped, lone, distinct)
	}
}
