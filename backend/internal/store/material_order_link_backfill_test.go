package store_test

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestOrdersFilledFromASelectionAreLinkedToIt(t *testing.T) {
	ctx := context.Background()
	url := storetest.SchemaURL(t)
	photos, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	reopen := func() {
		opened, err := store.Open(ctx, url, photos)
		if err != nil {
			t.Fatal(err)
		}
		_ = opened.Close()
	}
	reopen()
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if _, err := db.ExecContext(ctx, storetest.StartOfOlderServer+`
		ALTER TABLE material_orders DROP COLUMN selection_id;
		INSERT INTO cases (id, name, created_at, updated_at) VALUES (1, '王宅', '', '');
		INSERT INTO material_selections (id, case_id, location, item, spec, status, confirmed_at, created_at) VALUES
			(11, 1, '客浴', '地磚', '冠軍  60x60', 'confirmed', '2026-12-01T00:00:00Z', ''),
			(12, 1, '主浴', '地磚', '冠軍  60x60', 'confirmed', '2026-12-01T00:00:00Z', ''),
			(13, 1, '客浴', '壁磚', '白', 'draft', NULL, '');
		INSERT INTO material_orders (id, case_id, item, note, ordered_on, created_at, updated_at) VALUES
			(1, 1, '地磚 冠軍 60x60', '主浴、20 箱', '2026-12-02', '', ''),
			(2, 1, '灰色地磚', '客浴', '2026-12-02', '', ''),
			(3, 1, '壁磚 白', '客浴', '2026-12-02', '', '')`); err != nil {
		t.Fatal(err)
	}
	reopen()
	for order, want := range map[int64]sql.NullInt64{1: {Int64: 12, Valid: true}, 2: {}, 3: {}} {
		var linked sql.NullInt64
		if err := db.QueryRowContext(ctx, `SELECT selection_id FROM material_orders WHERE id = $1`, order).Scan(&linked); err != nil {
			t.Fatal(err)
		}
		if linked != want {
			t.Errorf("order %d is linked to %+v, want %+v", order, linked, want)
		}
	}
	if _, err := db.ExecContext(ctx, `UPDATE material_orders SET selection_id = NULL WHERE id = 1`); err != nil {
		t.Fatal(err)
	}
	reopen()
	var linked sql.NullInt64
	if err := db.QueryRowContext(ctx, `SELECT selection_id FROM material_orders WHERE id = 1`).Scan(&linked); err != nil {
		t.Fatal(err)
	}
	if linked.Valid {
		t.Errorf("an order the designer unlinked is linked again to %d", linked.Int64)
	}
}
