package store_test

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestListsSentBeforeVersionsWereKeptStayValid(t *testing.T) {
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
		ALTER TABLE case_outlet_lists DROP COLUMN sent_lines, DROP COLUMN unsent;
		ALTER TABLE crew_content_views DROP COLUMN done;
		INSERT INTO cases (id, name, created_at, updated_at) SELECT id, '王宅', '', '' FROM generate_series(1, 5) id;
		INSERT INTO case_outlets (id, case_id, space, kind, quantity, height_cm, created_at) SELECT id, id, '主臥', '雙插', 3, 60, '' FROM generate_series(1, 5) id;
		ALTER TABLE case_outlets ALTER COLUMN id RESTART WITH 100;
		INSERT INTO case_outlet_lists (case_id, awaiting, changed_at) VALUES (1, TRUE, ''), (2, TRUE, ''), (3, TRUE, ''), (4, FALSE, ''), (5, TRUE, '');
		INSERT INTO case_outlet_confirmations (case_id, version, lines, confirmed_at, confirmed_by)
			SELECT id, 1, '[{"id":' || id || ',"space":"主臥","kind":"雙插","quantity":' || CASE id WHEN 4 THEN 3 ELSE 2 END || ',"heightCm":60,"purpose":"","note":"","clientNote":"","addedByClient":false}]', '', '王太太' FROM generate_series(2, 5) id;
		INSERT INTO share_links (token, case_id, kind, target_id, created_at, sent_at) VALUES ('t2', 2, 'outlets', 2, '', '2026-12-01T00:00:00Z'), ('t3', 3, 'outlets', 3, '', NULL), ('t4', 4, 'outlets', 4, '', '2026-12-01T00:00:00Z');
		INSERT INTO crew_assignments (id, case_id, trade, starts_on, ends_on, created_at, done_at) VALUES (11, 4, '水電', '2026-12-01', '2026-12-02', '', '2026-12-02T00:00:00Z')`); err != nil {
		t.Fatal(err)
	}
	dataStore := open()
	defer func() { _ = dataStore.Close() }()
	for caseID, want := range map[int64]struct {
		what             string
		awaiting, unsent bool
		quantity         int
	}{
		1: {"never sent", true, true, 3},
		2: {"changed and sent again", true, false, 3},
		3: {"changed after confirming, not sent", false, true, 2},
		4: {"confirmed", false, false, 3},
		5: {"confirmed, link stopped, then changed", false, true, 2},
	} {
		shown, err := dataStore.ClientOutlets(ctx, caseID)
		if err != nil {
			t.Fatal(err)
		}
		list, err := dataStore.CaseOutlets(ctx, caseID)
		if err != nil {
			t.Fatal(err)
		}
		if shown.Awaiting != want.awaiting || shown.Lines[0].Quantity != want.quantity || list.Unsent != want.unsent {
			t.Errorf("%s: client sees %+v awaiting %v, unsent %v", want.what, shown.Lines, shown.Awaiting, list.Unsent)
		}
	}
	finished, err := dataStore.GetCrewAssignment(ctx, 11)
	if err != nil {
		t.Fatal(err)
	}
	if finished.DoneChange != nil {
		t.Errorf("work finished before the upgrade is flagged: %+v", finished.DoneChange)
	}
	if _, err := dataStore.AddOutlets(ctx, 4, store.OutletsInput{Outlets: []store.OutletSpec{{Kind: "網路", Quantity: 1}}}); err != nil {
		t.Fatal(err)
	}
	_ = open().Close()
	if finished, err = dataStore.GetCrewAssignment(ctx, 11); err != nil || finished.DoneChange == nil {
		t.Errorf("restarting the server forgets a change after the work was done: %+v, %v", finished.DoneChange, err)
	}
}
