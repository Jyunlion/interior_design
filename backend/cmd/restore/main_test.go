package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func writeBackup(t *testing.T, contents any) string {
	t.Helper()
	encoded, err := json.Marshal(contents)
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "backup.json")
	if err := os.WriteFile(path, encoded, 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func backupWithOneCase(t *testing.T) string {
	t.Helper()
	source := storetest.Open(t)
	ctx := context.Background()
	if _, err := source.CreateCase(ctx, store.NewCaseInput{CaseInput: store.CaseInput{Name: "林宅"}}); err != nil {
		t.Fatal(err)
	}
	tables, err := source.DumpTables(ctx)
	if err != nil {
		t.Fatal(err)
	}
	return writeBackup(t, map[string]any{"exportedAt": "2026-12-11T00:00:00Z", "tables": tables})
}

func runRestore(databaseURL string, args ...string) (int, string, string) {
	var stdout, stderr bytes.Buffer
	getenv := func(key string) string {
		if key == "DATABASE_URL" {
			return databaseURL
		}
		return ""
	}
	code := run(context.Background(), args, getenv, &stdout, &stderr)
	return code, stdout.String(), stderr.String()
}

func TestRestoreIntoEmptyDatabaseThenRefusesASecondTime(t *testing.T) {
	path := backupWithOneCase(t)
	target := storetest.SchemaURL(t)

	code, out, errOut := runRestore(target, "--dry-run", path)
	if code != 0 || !strings.Contains(out, "試還原成功") || !strings.Contains(out, "案件（cases）：1 筆") {
		t.Fatalf("dry run: %d %q %q", code, out, errOut)
	}
	code, out, errOut = runRestore(target, path)
	if code != 0 || !strings.Contains(out, "還原完成") || !strings.Contains(out, "案件（cases）：1 筆") || !strings.Contains(out, "照片與文件檔案本身不在備份內") {
		t.Fatalf("restore: %d %q %q", code, out, errOut)
	}
	code, _, errOut = runRestore(target, path)
	if code != 1 || !strings.Contains(errOut, "目標資料庫已有資料") {
		t.Fatalf("second restore: %d %q", code, errOut)
	}
}

func TestRowsOfAnOlderBackupAreFilledInOnTheNextStart(t *testing.T) {
	path := writeBackup(t, map[string]any{"tables": map[string]any{
		"cases":            []any{map[string]any{"id": 1, "name": "林宅", "created_at": "", "updated_at": ""}},
		"crew_assignments": []any{map[string]any{"id": 11, "case_id": 1, "trade": "磁磚", "starts_on": "2026-12-28", "ends_on": "2026-12-28", "created_at": "", "confirmed_at": "2026-12-01T00:00:00Z"}},
	}})
	target := storetest.SchemaURL(t)
	db, err := sql.Open("pgx", target)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	start := func() {
		opened, err := store.Open(t.Context(), target, nil)
		if err != nil {
			t.Fatal(err)
		}
		_ = opened.Close()
	}
	start()
	if _, err := db.ExecContext(t.Context(), `DO $$ BEGIN EXECUTE format('COMMENT ON TABLE crew_outlet_views IS %L', (obj_description('crew_outlet_views'::regclass)::jsonb || '{"settled": true}')::text); END $$`); err != nil {
		t.Fatal(err)
	}
	if code, _, errOut := runRestore(target, path); code != 0 {
		t.Fatalf("restore: %d %q", code, errOut)
	}
	start()
	var known bool
	if err := db.QueryRowContext(t.Context(), `SELECT known_confirmed AND known_starts_on = '2026-12-28' FROM crew_assignments WHERE id = 11`).Scan(&known); err != nil || !known {
		t.Fatalf("the restored crew knows its confirmed date: %v, error %v", known, err)
	}
}

func TestDryRunWithoutDatabaseOnlyChecksTheFile(t *testing.T) {
	path := writeBackup(t, map[string]any{"tables": map[string]any{"cases": []any{map[string]any{"id": 1}}}})
	code, out, errOut := runRestore("", "--dry-run", path)
	if code != 0 || !strings.Contains(out, "未連線資料庫") || !strings.Contains(out, "案件（cases）：1 筆") {
		t.Fatalf("dry run: %d %q %q", code, out, errOut)
	}
	code, _, errOut = runRestore("", path)
	if code != 1 || !strings.Contains(errOut, "請設定 DATABASE_URL") {
		t.Fatalf("missing database: %d %q", code, errOut)
	}
}

func TestRejectsLegacyAndBrokenFiles(t *testing.T) {
	legacy := writeBackup(t, map[string]any{"cases": []any{}})
	if code, _, errOut := runRestore("", "--dry-run", legacy); code != 1 || !strings.Contains(errOut, "舊版備份檔") {
		t.Fatalf("legacy: %d %q", code, errOut)
	}
	broken := filepath.Join(t.TempDir(), "broken.json")
	if err := os.WriteFile(broken, []byte("{"), 0o600); err != nil {
		t.Fatal(err)
	}
	if code, _, errOut := runRestore("", "--dry-run", broken); code != 1 || !strings.Contains(errOut, "不是正確的備份 JSON") {
		t.Fatalf("broken: %d %q", code, errOut)
	}
	if code, _, _ := runRestore(""); code != 2 {
		t.Fatalf("no file argument: %d", code)
	}
}

func TestDryRunReadsGzippedAutoBackup(t *testing.T) {
	var compressed bytes.Buffer
	writer := gzip.NewWriter(&compressed)
	if err := json.NewEncoder(writer).Encode(map[string]any{"tables": map[string]any{"cases": []any{map[string]any{"id": 1}}}}); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "interior-design-backup-20261211.json.gz")
	if err := os.WriteFile(path, compressed.Bytes(), 0o600); err != nil {
		t.Fatal(err)
	}
	code, out, errOut := runRestore("", "--dry-run", path)
	if code != 0 || !strings.Contains(out, "案件（cases）：1 筆") {
		t.Fatalf("gzip dry run: %d %q %q", code, out, errOut)
	}
}
