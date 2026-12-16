package store_test

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestPaidMilestonesBackfillReceiptLinksOnce(t *testing.T) {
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
	if _, err := db.ExecContext(ctx, `INSERT INTO cases (name, created_at, updated_at) VALUES ('王宅', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`); err != nil {
		t.Fatal(err)
	}
	milestones := []struct {
		position   int
		name       string
		paidAmount int64
	}{
		{0, "paid", 100000},
		{1, "revoked", 50000},
		{2, "unpaid", 0},
	}
	for _, m := range milestones {
		if _, err := db.ExecContext(ctx,
			`INSERT INTO payment_milestones (case_id, position, name, amount, paid_at, paid_amount, paid_recorded_at)
			 SELECT id, $1, $2, 100000, CASE WHEN $3 > 0 THEN '2026-11-03T00:00:00Z' END, $3, CASE WHEN $3 > 0 THEN '2026-11-03T01:00:00Z' END FROM cases`,
			m.position, m.name, m.paidAmount); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.ExecContext(ctx,
		`INSERT INTO share_links (token, case_id, kind, target_id, created_at, revoked_at)
		 SELECT 'old-revoked', case_id, 'payment', id, '2026-11-01T00:00:00Z', '2026-11-02T00:00:00Z' FROM payment_milestones WHERE name = 'revoked'`); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		again, err := store.Open(ctx, url, photos)
		if err != nil {
			t.Fatal(err)
		}
		_ = again.Close()
	}
	rows, err := db.QueryContext(ctx,
		`SELECT m.name, l.token, l.created_at FROM payment_milestones m JOIN share_links l ON l.kind = 'payment' AND l.target_id = m.id AND l.revoked_at IS NULL ORDER BY m.position`)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	var names []string
	for rows.Next() {
		var name, token, createdAt string
		if err := rows.Scan(&name, &token, &createdAt); err != nil {
			t.Fatal(err)
		}
		if len(token) != 43 {
			t.Errorf("%s token %q should look like a generated share token", name, token)
		}
		if createdAt != "2026-11-03T01:00:00Z" {
			t.Errorf("%s link created_at = %q, want the payment record time", name, createdAt)
		}
		names = append(names, name)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if len(names) != 1 || names[0] != "paid" {
		t.Fatalf("active backfilled links = %v, want only the paid milestone (revoked stays revoked, unpaid gets none)", names)
	}
}
