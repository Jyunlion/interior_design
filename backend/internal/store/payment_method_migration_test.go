package store_test

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestPaymentsFromTransferReportsBackfillTransferMethod(t *testing.T) {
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
		`INSERT INTO payment_milestones (case_id, position, name, amount, requested_at, paid_amount) SELECT id, 0, 'first', 100000, '2026-11-01T00:00:00Z', 70000 FROM cases`,
		`INSERT INTO milestone_payments (milestone_id, paid_at, amount, recorded_at) SELECT id, '2026-11-03T00:00:00Z', 40000, '2026-11-03T00:00:00Z' FROM payment_milestones`,
		`INSERT INTO milestone_payments (milestone_id, paid_at, amount, recorded_at) SELECT id, '2026-11-04T00:00:00Z', 30000, '2026-11-04T00:00:00Z' FROM payment_milestones`,
		`INSERT INTO payment_transfer_reports (milestone_id, amount, transferred_on, account_last5, reported_by, reported_at, resolution, payment_id)
		 SELECT milestone_id, 40000, '2026-11-03', '12345', '王先生', '2026-11-03T00:00:00Z', 'recorded', id FROM milestone_payments WHERE amount = 40000`,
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
	rows, err := db.QueryContext(ctx, `SELECT amount, method, account_last5 FROM milestone_payments ORDER BY paid_at`)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	type payment struct {
		amount int64
		method string
		last5  string
	}
	var got []payment
	for rows.Next() {
		var p payment
		if err := rows.Scan(&p.amount, &p.method, &p.last5); err != nil {
			t.Fatal(err)
		}
		got = append(got, p)
	}
	want := []payment{{40000, "transfer", "12345"}, {30000, "", ""}}
	if len(got) != len(want) || got[0] != want[0] || got[1] != want[1] {
		t.Fatalf("payments = %+v, want %+v", got, want)
	}
}
