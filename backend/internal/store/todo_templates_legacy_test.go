package store_test

import (
	"context"
	"database/sql"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestStoredTodoTemplatesWithoutOffsetsStillLoad(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	url := storetest.SchemaURL(t)
	photos, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	dataStore, err := store.Open(ctx, url, photos)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = dataStore.Close() }()
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if _, err := db.ExecContext(ctx, `INSERT INTO studio_todo_templates (id, templates, updated_at) VALUES (1, '[{"name":"驗收前","forClient":true,"items":["確認驗收時間","準備鑰匙"]}]', '2026-12-19T00:00:00Z')`); err != nil {
		t.Fatal(err)
	}
	templates, err := dataStore.ListTodoTemplates(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(templates) != 1 || len(templates[0].Items) != 2 || templates[0].Items[1] != (store.TodoTemplateItem{Title: "準備鑰匙"}) {
		t.Fatalf("legacy templates: %+v", templates)
	}
	saved, err := dataStore.ReplaceTodoTemplates(ctx, templates)
	if err != nil || saved[0].Items[0].Anchor != "" {
		t.Fatalf("resave: %+v %v", saved, err)
	}
}
