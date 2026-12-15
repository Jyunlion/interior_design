package store_test

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestExistingShareUploadsAreMarkedAsLinkUploads(t *testing.T) {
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
	rows := map[string]string{
		"designer":      `UPDATE photos SET link_upload = false WHERE file_name = $1`,
		"client":        `UPDATE photos SET link_upload = false, client_upload = true WHERE file_name = $1`,
		"crew request":  `UPDATE photos SET link_upload = false, crew_request_assignment_id = 1 WHERE file_name = $1`,
		"crew claim":    `UPDATE photos SET link_upload = false, crew_claim_assignment_id = 1 WHERE file_name = $1`,
		"crew site":     `UPDATE photos SET link_upload = false, crew_assignment_id = 1 WHERE file_name = $1`,
		"punch fix":     `UPDATE photos SET link_upload = false, punch_fix_item_id = 1 WHERE file_name = $1`,
		"transfer shot": `UPDATE photos SET link_upload = false, transfer_milestone_id = 1 WHERE file_name = $1`,
	}
	for label, legacy := range rows {
		if _, err := db.ExecContext(ctx,
			`INSERT INTO photos (case_id, file_name, content_type, created_at) SELECT id, $1, 'image/jpeg', '2026-01-01T00:00:00Z' FROM cases`, label); err != nil {
			t.Fatal(err)
		}
		if _, err := db.ExecContext(ctx, legacy, label); err != nil {
			t.Fatal(err)
		}
	}
	again, err := store.Open(ctx, url, photos)
	if err != nil {
		t.Fatal(err)
	}
	_ = again.Close()
	for label := range rows {
		var marked bool
		if err := db.QueryRowContext(ctx, `SELECT link_upload FROM photos WHERE file_name = $1`, label).Scan(&marked); err != nil {
			t.Fatal(err)
		}
		if marked != (label != "designer") {
			t.Errorf("%s: link_upload = %v", label, marked)
		}
	}
}
