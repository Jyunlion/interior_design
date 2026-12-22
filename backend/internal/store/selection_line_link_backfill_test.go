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

func TestOlderDraftsAreMatchedToTheirSelectionsAndLostDifferencesComeBack(t *testing.T) {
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
	if _, err := db.ExecContext(ctx, `
		INSERT INTO cases (id, name, created_at, updated_at) VALUES (1, '王宅', '', '');
		INSERT INTO change_orders (id, case_id, number, title, reason, status, total, created_at) VALUES
			(1, 1, 1, '草稿', '', 'draft', 0, ''),
			(2, 1, 2, '已傳', '', 'sent', 0, '');
		INSERT INTO material_selections (id, case_id, location, item, spec, status, confirmed_at, created_at, price_delta, change_order_id) VALUES
			(11, 1, '廚房', '檯面', '石英石', 'confirmed', '2026-12-01T00:00:00Z', '', 12000, 1),
			(12, 1, '', '地磚', '霧面灰', 'confirmed', '2026-12-01T00:00:00Z', '', 500, 1),
			(13, 1, '主臥', '窗簾', '米色', 'confirmed', '2026-12-01T00:00:00Z', '', 800, 1),
			(14, 1, '客廳', '燈', '嵌燈', 'confirmed', '2026-12-01T00:00:00Z', '', 900, 2);
		INSERT INTO line_items (id, owner_kind, owner_id, position, trade, name, unit, quantity_milli, unit_price, brand_model) VALUES
			(1, 'change_order', 1, 0, '', '搬運', '式', 1000, 500, ''),
			(2, 'change_order', 1, 1, '', '廚房石英石', '式', 1000, 11000, '石英石'),
			(3, 'change_order', 1, 2, '', '地磚 選材價差', '式', 1000, 500, ''),
			(4, 'change_order', 2, 0, '', '燈具升級', '式', 1000, 900, ''),
			(5, 'quote', 1, 0, '', '廚房 檯面 選材價差', '式', 1000, 900, '石英石')`); err != nil {
		t.Fatal(err)
	}
	reopen()
	reopen()
	if got, want := idPairs(t, db, `SELECT id, COALESCE(selection_id, 0) FROM line_items`), map[int64]int64{1: 0, 2: 11, 3: 12, 4: 0, 5: 0}; !maps.Equal(got, want) {
		t.Errorf("selection of each line = %v, want %v", got, want)
	}
	if got, want := idPairs(t, db, `SELECT id, COALESCE(change_order_id, 0) FROM material_selections`), map[int64]int64{11: 1, 12: 1, 13: 0, 14: 2}; !maps.Equal(got, want) {
		t.Errorf("change order of each selection = %v, want %v", got, want)
	}
}

func idPairs(t *testing.T, db *sql.DB, query string) map[int64]int64 {
	t.Helper()
	rows, err := db.QueryContext(context.Background(), query)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	pairs := map[int64]int64{}
	for rows.Next() {
		var id, linked int64
		if err := rows.Scan(&id, &linked); err != nil {
			t.Fatal(err)
		}
		pairs[id] = linked
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return pairs
}
