package store_test

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestPaidExpensesBackfillPaidOnFromSpentOn(t *testing.T) {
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
	if _, err := db.ExecContext(ctx, `INSERT INTO case_expenses (case_id, spent_on, payee, amount, paid, paid_on, created_at) SELECT id, '2026-10-05', '阿明', 100, 1, NULL, '2026-10-05T00:00:00Z' FROM cases`); err != nil {
		t.Fatal(err)
	}
	if _, err := db.ExecContext(ctx, `INSERT INTO case_expenses (case_id, spent_on, payee, amount, paid, paid_on, created_at) SELECT id, '2026-10-06', '冠軍建材', 200, 0, NULL, '2026-10-06T00:00:00Z' FROM cases`); err != nil {
		t.Fatal(err)
	}
	if _, err := db.ExecContext(ctx, `INSERT INTO case_expenses (case_id, spent_on, payee, amount, paid, paid_on, created_at) SELECT id, '2026-12-20', '陳師傅', 300, 1, NULL, '2026-10-06T23:00:00Z' FROM cases`); err != nil {
		t.Fatal(err)
	}
	again, err := store.Open(ctx, url, photos)
	if err != nil {
		t.Fatal(err)
	}
	_ = again.Close()
	rows, err := db.QueryContext(ctx, `SELECT payee, COALESCE(paid_on, '') FROM case_expenses ORDER BY id`)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	want := map[string]string{"阿明": "2026-10-05", "冠軍建材": "", "陳師傅": "2026-10-07"}
	for rows.Next() {
		var payee, paidOn string
		if err := rows.Scan(&payee, &paidOn); err != nil {
			t.Fatal(err)
		}
		if want[payee] != paidOn {
			t.Errorf("%s paid_on = %q, want %q", payee, paidOn, want[payee])
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
}
