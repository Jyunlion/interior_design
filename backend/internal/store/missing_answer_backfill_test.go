package store_test

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestEarlierReasonsBecomeAnswersOfTheItemsMissingThen(t *testing.T) {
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
		ALTER TABLE crew_photo_items DROP COLUMN missing_answer, DROP COLUMN missing_asked_at;
		INSERT INTO cases (id, name, created_at, updated_at) VALUES (1, '王宅', '', '');
		INSERT INTO crew_assignments (id, case_id, trade, starts_on, ends_on, created_at, done_at, photo_missing_reason) VALUES
			(11, 1, '木作', '2026-12-21', '2026-12-22', '', '2026-12-22T09:00:00Z', '這次沒做這項'),
			(12, 1, '水電', '2026-12-21', '2026-12-22', '', NULL, '');
		INSERT INTO crew_photo_items (id, case_id, crew_assignment_id, position, name, waived_at, created_at) VALUES
			(1, 1, 11, 0, '天花骨架', NULL, '2026-12-20T00:00:00Z'),
			(2, 1, 11, 1, '管線走向', '2026-12-22T10:00:00Z', '2026-12-20T00:00:00Z'),
			(3, 1, 11, 2, '檢修孔', NULL, '2026-12-23T00:00:00Z'),
			(4, 1, 12, 0, '試壓表', NULL, '2026-12-20T00:00:00Z')`); err != nil {
		t.Fatal(err)
	}
	dataStore := open()
	defer func() { _ = dataStore.Close() }()
	answers := func() map[int64]string {
		found := map[int64]string{}
		for _, id := range []int64{11, 12} {
			assignment, err := dataStore.GetCrewAssignment(ctx, id)
			if err != nil {
				t.Fatal(err)
			}
			for _, item := range assignment.PhotoItems {
				found[item.ID] = item.Answer
			}
		}
		return found
	}
	if got := answers(); got[1] != "這次沒做這項" || got[2] != "" || got[3] != "" || got[4] != "" {
		t.Fatalf("answers after the upgrade = %v", got)
	}
	if _, err := db.ExecContext(ctx, `UPDATE crew_photo_items SET missing_answer = '' WHERE id = 1`); err != nil {
		t.Fatal(err)
	}
	_ = open().Close()
	if got := answers(); got[1] != "" {
		t.Fatalf("restarting the server fills an answer again: %v", got)
	}
}
