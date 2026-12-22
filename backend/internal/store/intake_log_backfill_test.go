package store_test

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestOldIntakePhotoLogsAreMarkedOnUpgrade(t *testing.T) {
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
	if _, err := db.ExecContext(ctx, `INSERT INTO cases (name, created_at, updated_at) VALUES ('王宅', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`); err != nil {
		t.Fatal(err)
	}
	want := map[string]bool{
		store.IntakePhotoLogSummary(2):     true,
		store.IntakeReferenceLogSummary(1): true,
		"拆除完成，對照新客需求調查附的現況照片（2 張）":         false,
	}
	for summary := range want {
		if _, err := db.ExecContext(ctx, `INSERT INTO site_logs (case_id, log_date, summary, created_at) SELECT id, '2026-01-01', $1, '2026-01-01T00:00:00Z' FROM cases`, summary); err != nil {
			t.Fatal(err)
		}
	}
	reopen()
	for summary, marked := range want {
		var fromIntake bool
		if err := db.QueryRowContext(ctx, `SELECT from_intake FROM site_logs WHERE summary = $1`, summary).Scan(&fromIntake); err != nil {
			t.Fatal(err)
		}
		if fromIntake != marked {
			t.Errorf("%s: from_intake = %v, want %v", summary, fromIntake, marked)
		}
	}
}
