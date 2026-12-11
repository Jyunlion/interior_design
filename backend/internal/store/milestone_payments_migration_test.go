package store_test

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestPaidMilestonesBackfillPaymentsAndReopenShortfalls(t *testing.T) {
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
	seed := `INSERT INTO payment_milestones (case_id, position, name, amount, requested_at, paid_at, paid_amount, receipt_no)
		SELECT id, $1, $2, $3, '2026-11-01T00:00:00Z', $4, $5, $6 FROM cases`
	milestones := []struct {
		position   int
		name       string
		amount     int64
		paidAt     any
		paidAmount int64
		receiptNo  string
	}{
		{0, "full", 100000, "2026-11-03T00:00:00Z", 100000, "AB-1"},
		{1, "short", 34920, "2026-11-04T00:00:00Z", 30000, "AB-2"},
		{2, "unpaid", 50000, nil, 0, ""},
	}
	for _, m := range milestones {
		if _, err := db.ExecContext(ctx, seed, m.position, m.name, m.amount, m.paidAt, m.paidAmount, m.receiptNo); err != nil {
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
	rows, err := db.QueryContext(ctx,
		`SELECT m.name, m.paid_at IS NOT NULL, COUNT(p.id), COALESCE(SUM(p.amount), 0), COALESCE(MAX(p.receipt_no), '')
		 FROM payment_milestones m LEFT JOIN milestone_payments p ON p.milestone_id = m.id GROUP BY m.id, m.name, m.paid_at ORDER BY m.position`)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	type state struct {
		closed   bool
		payments int
		sum      int64
		receipt  string
	}
	want := map[string]state{
		"full":   {true, 1, 100000, "AB-1"},
		"short":  {false, 1, 30000, "AB-2"},
		"unpaid": {false, 0, 0, ""},
	}
	for rows.Next() {
		var name string
		var got state
		if err := rows.Scan(&name, &got.closed, &got.payments, &got.sum, &got.receipt); err != nil {
			t.Fatal(err)
		}
		if got != want[name] {
			t.Errorf("%s = %+v, want %+v", name, got, want[name])
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
}
