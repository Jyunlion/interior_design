package store_test

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestEarlierConfirmationsAndOpensBecomeTheDatesTheCrewKnows(t *testing.T) {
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
		ALTER TABLE crew_assignments DROP COLUMN known_starts_on, DROP COLUMN known_ends_on, DROP COLUMN known_confirmed, DROP COLUMN dates_changed_at, DROP COLUMN dates_seen_at;
		INSERT INTO cases (id, name, created_at, updated_at) VALUES (1, '王宅', '', '');
		INSERT INTO crew_assignments (id, case_id, trade, starts_on, ends_on, created_at, confirmed_at) VALUES
			(11, 1, '磁磚', '2026-12-28', '2026-12-28', '', '2026-12-01T00:00:00Z'),
			(12, 1, '油漆', '2026-12-28', '2026-12-28', '', NULL),
			(13, 1, '木作', '2026-12-28', '2026-12-28', '', NULL);
		INSERT INTO share_links (token, case_id, kind, target_id, created_at, last_opened_at) VALUES ('opened', 1, 'crew', 12, '', '2026-12-02T00:00:00Z')`); err != nil {
		t.Fatal(err)
	}
	dataStore := open()
	defer func() { _ = dataStore.Close() }()
	for id, wantChange := range map[int64]bool{11: true, 12: true, 13: false} {
		moved, _, err := dataStore.UpdateCrewAssignment(ctx, id, store.CrewAssignmentInput{Trade: "磁磚", StartsOn: "2026-12-22"})
		if err != nil {
			t.Fatal(err)
		}
		if got := moved.DateChange != nil && moved.DateChange.StartsOn == "2026-12-28"; got != wantChange {
			t.Errorf("crew %d date change = %+v, want one: %v", id, moved.DateChange, wantChange)
		}
	}
	_ = open().Close()
	moved, err := dataStore.GetCrewAssignment(ctx, 12)
	if err != nil {
		t.Fatal(err)
	}
	if moved.DatesSeenAt != nil {
		t.Error("restarting the server marks the new date as seen")
	}
}
