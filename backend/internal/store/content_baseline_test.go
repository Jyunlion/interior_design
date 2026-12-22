package store_test

import (
	"context"
	"database/sql"
	"errors"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestLinksSentBeforeTheGuardGetABaselineOnce(t *testing.T) {
	ctx := context.Background()
	url := storetest.SchemaURL(t)
	photos, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	open := func() *store.Store {
		t.Helper()
		opened, err := store.Open(ctx, url, photos)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = opened.Close() })
		return opened
	}
	open()
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	run := func(statement string) {
		t.Helper()
		if _, err := db.ExecContext(ctx, statement); err != nil {
			t.Fatal(err)
		}
	}
	run(`INSERT INTO cases (name, created_at, updated_at) VALUES ('王宅', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`)
	run(`INSERT INTO handover_items (case_id, position, name, quantity, note, created_at) SELECT id, 0, '大門鑰匙', 3, '', '2026-01-01T00:00:00Z' FROM cases`)
	run(`INSERT INTO share_links (token, case_id, kind, target_id, created_at) SELECT 'sent-before', id, 'handover', id, '2026-01-02T00:00:00Z' FROM cases`)
	var caseID, itemID int64
	if err := db.QueryRowContext(ctx, `SELECT case_id, id FROM handover_items`).Scan(&caseID, &itemID); err != nil {
		t.Fatal(err)
	}

	if err := open().SetHandoverItemReceived(ctx, caseID, itemID, true, nil); err != nil {
		t.Fatalf("an old page of unchanged content must still work: %v", err)
	}
	run(`UPDATE handover_items SET received_at = NULL, note = '少一支'`)
	if err := open().SetHandoverItemReceived(ctx, caseID, itemID, true, nil); !errors.Is(err, store.ErrContentChanged) {
		t.Fatalf("restarting must not move the baseline to the changed content: %v", err)
	}
}
