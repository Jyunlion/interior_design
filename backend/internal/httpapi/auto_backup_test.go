package httpapi

import (
	"compress/gzip"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

type backupTestEnv struct {
	*testClient
	db       *sql.DB
	blobsDir string
}

func newBackupTestEnv(t *testing.T) backupTestEnv {
	t.Helper()
	return newBackupTestEnvWithPhotos(t, func(photos blob.Store) blob.Store { return photos })
}

func newBackupTestEnvWithPhotos(t *testing.T, wrap func(blob.Store) blob.Store) backupTestEnv {
	t.Helper()
	url := storetest.SchemaURL(t)
	blobsDir := t.TempDir()
	photos, err := blob.NewDir(blobsDir)
	if err != nil {
		t.Fatal(err)
	}
	dataStore, err := store.Open(context.Background(), url, wrap(photos))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = dataStore.Close() })
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	now := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	tc := &testClient{t: t, store: dataStore, clock: &now}
	dataStore.SetClock(func() time.Time { return *tc.clock })
	tc.server = httptest.NewServer(NewRouter(Config{Store: dataStore, Password: testPassword, JobToken: testJobToken}))
	t.Cleanup(tc.server.Close)
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	tc.client = &http.Client{Jar: jar}
	return backupTestEnv{testClient: tc, db: db, blobsDir: blobsDir}
}

func (env backupTestEnv) runBackupJob(token string, wantStatus int) autoBackupResult {
	env.t.Helper()
	request, err := http.NewRequest(http.MethodPost, env.server.URL+"/api/jobs/daily-backup", nil)
	if err != nil {
		env.t.Fatal(err)
	}
	if token != "" {
		request.Header.Set(jobTokenHeader, token)
	}
	var result autoBackupResult
	env.send(request, wantStatus, &result)
	return result
}

func (env backupTestEnv) backupFiles() []string {
	env.t.Helper()
	entries, err := os.ReadDir(filepath.Join(env.blobsDir, "backups"))
	if err != nil {
		env.t.Fatal(err)
	}
	names := []string{}
	for _, entry := range entries {
		names = append(names, entry.Name())
	}
	return names
}

func TestDailyBackupStoresGzipAndKeepsThirtyDays(t *testing.T) {
	t.Parallel()
	env := newBackupTestEnv(t)
	env.runBackupJob("", http.StatusUnauthorized)
	env.runBackupJob("wrong", http.StatusUnauthorized)
	env.login()
	env.do(http.MethodGet, "/api/backups/latest", nil, http.StatusNotFound, nil)
	var c store.CaseWithSummary
	env.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅"}, http.StatusCreated, &c)

	first := env.runBackupJob(testJobToken, http.StatusOK)
	if first.FileName != "interior-design-backup-20261201-170000.json.gz" || first.SizeBytes == 0 || first.Pruned != 0 {
		t.Fatalf("first backup: %+v", first)
	}
	var status store.BackupStatus
	env.do(http.MethodGet, "/api/backup-status", nil, http.StatusOK, &status)
	if status.Due || status.LastExportAt != nil || status.LastAutoBackupAt == nil || !status.LastAutoBackupAt.Equal(*env.clock) {
		t.Fatalf("auto backup should satisfy the reminder and keep manual date empty: %+v", status)
	}

	env.anonymous().do(http.MethodGet, "/api/backups/latest", nil, http.StatusUnauthorized, nil)
	response, err := env.client.Get(env.server.URL + "/api/backups/latest")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK || response.Header.Get("Content-Type") != "application/gzip" ||
		response.Header.Get("Content-Disposition") != `attachment; filename="interior-design-backup-20261201-170000.json.gz"` {
		t.Fatalf("download: %d %v", response.StatusCode, response.Header)
	}
	unzipped, err := gzip.NewReader(response.Body)
	if err != nil {
		t.Fatal(err)
	}
	var backup fullExport
	if err := json.NewDecoder(unzipped).Decode(&backup); err != nil {
		t.Fatal(err)
	}
	if len(backup.Cases) != 1 || backup.Tables["cases"] == nil {
		t.Fatalf("backup content: %d cases, tables %d", len(backup.Cases), len(backup.Tables))
	}
	if _, ok := backup.Tables["auto_backups"]; ok {
		t.Fatal("backup bookkeeping must not be inside the backup")
	}

	*env.clock = env.clock.Add(2 * time.Hour)
	if again := env.runBackupJob(testJobToken, http.StatusOK); again.FileName != "interior-design-backup-20261201-190000.json.gz" {
		t.Fatalf("second backup of the day: %+v", again)
	}
	if files := env.backupFiles(); len(files) != 1 {
		t.Fatalf("same Taipei day should replace the file: %v", files)
	}
	*env.clock = env.clock.Add(24 * time.Hour)
	env.runBackupJob(testJobToken, http.StatusOK)
	if files := env.backupFiles(); len(files) != 2 {
		t.Fatalf("files after two days: %v", files)
	}

	*env.clock = env.clock.Add(30*24*time.Hour - time.Hour)
	env.login()
	last := env.runBackupJob(testJobToken, http.StatusOK)
	if last.Pruned != 1 || last.FileName != "interior-design-backup-20270101-180000.json.gz" {
		t.Fatalf("only backups older than 30 days are pruned: %+v", last)
	}
	files := env.backupFiles()
	if len(files) != 2 || files[0] != "interior-design-backup-20261202-190000.json.gz" {
		t.Fatalf("files after pruning: %v", files)
	}
	_, body := env.fetch("/api/backups/latest")
	if len(body) != int(last.SizeBytes) {
		t.Fatalf("latest download should be the newest backup: %d bytes, want %d", len(body), last.SizeBytes)
	}
}

func TestDailyDigestJobAlsoBacksUp(t *testing.T) {
	t.Parallel()
	env := newBackupTestEnv(t)
	request, err := http.NewRequest(http.MethodPost, env.server.URL+"/api/jobs/daily-digest", nil)
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set(jobTokenHeader, testJobToken)
	var response dailyDigestResponse
	env.send(request, http.StatusOK, &response)
	if response.Backup == nil || response.Backup.FileName != "interior-design-backup-20261201-170000.json.gz" || len(response.Errors) != 0 {
		t.Fatalf("digest job backup: %+v", response)
	}
}

func TestBackupsAreNeverServedAsPhotosOrDocuments(t *testing.T) {
	t.Parallel()
	env := newBackupTestEnv(t)
	env.login()
	client := env.anonymous()
	var c store.CaseWithSummary
	env.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅"}, http.StatusCreated, &c)
	result := env.runBackupJob(testJobToken, http.StatusOK)
	backupName := store.AutoBackupPrefix + result.FileName

	document := env.uploadDocument(c.ID, map[string]string{"title": "平面配置圖", "category": "drawing"}, "application/pdf", "%PDF-1", http.StatusCreated)
	var progress shareLinkResponse
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	var photo struct{ ID int64 }
	client.uploadPhotoTo("/api/share/"+progress.Token+"/photos", http.StatusCreated, &photo)
	env.do(http.MethodGet, fmt.Sprintf("/api/photos/%d", photo.ID), nil, http.StatusOK, nil)
	env.do(http.MethodGet, fmt.Sprintf("/api/documents/%d/file", document.ID), nil, http.StatusOK, nil)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, photo.ID), nil, http.StatusOK, nil)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/documents/%d", progress.Token, document.ID), nil, http.StatusOK, nil)

	for _, name := range []string{backupName, "./" + backupName, "x/../" + backupName} {
		if _, err := env.db.Exec(`UPDATE photos SET file_name = $1 WHERE id = $2`, name, photo.ID); err != nil {
			t.Fatal(err)
		}
		if _, err := env.db.Exec(`UPDATE case_documents SET file_name = $1 WHERE id = $2`, name, document.ID); err != nil {
			t.Fatal(err)
		}
		env.do(http.MethodGet, fmt.Sprintf("/api/photos/%d", photo.ID), nil, http.StatusNotFound, nil)
		env.do(http.MethodGet, fmt.Sprintf("/api/photos/%d?size=thumb", photo.ID), nil, http.StatusNotFound, nil)
		env.do(http.MethodGet, fmt.Sprintf("/api/documents/%d/file", document.ID), nil, http.StatusNotFound, nil)
		client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, photo.ID), nil, http.StatusNotFound, nil)
		client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/documents/%d", progress.Token, document.ID), nil, http.StatusNotFound, nil)
	}
}

func (env backupTestEnv) breakBackupStorage() {
	env.t.Helper()
	if err := os.RemoveAll(filepath.Join(env.blobsDir, "backups")); err != nil {
		env.t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(env.blobsDir, "backups"), []byte("x"), 0o600); err != nil {
		env.t.Fatal(err)
	}
}

func (env backupTestEnv) repairBackupStorage() {
	env.t.Helper()
	if err := os.Remove(filepath.Join(env.blobsDir, "backups")); err != nil {
		env.t.Fatal(err)
	}
}

func (env backupTestEnv) backupStatus() store.BackupStatus {
	env.t.Helper()
	env.login()
	var status store.BackupStatus
	env.do(http.MethodGet, "/api/backup-status", nil, http.StatusOK, &status)
	return status
}

func TestAutoBackupHealthRecordsFailuresAndStaleness(t *testing.T) { //nolint:paralleltest // swaps the process-wide slog default
	env := newBackupTestEnv(t)
	logs := captureLogs(t)
	if status := env.backupStatus(); status.AutoBackupHealth != store.AutoBackupHealthy || status.LastAutoBackupFailure != nil || status.AutoBackupDaysWithoutSuccess != nil {
		t.Fatalf("an install without a scheduler must not warn: %+v", status)
	}

	env.breakBackupStorage()
	env.runBackupJob(testJobToken, http.StatusInternalServerError)
	status := env.backupStatus()
	if status.AutoBackupHealth != store.AutoBackupFailing || status.LastAutoBackupFailure == nil ||
		!status.LastAutoBackupFailure.At.Equal(*env.clock) || status.LastAutoBackupFailure.Error == "" {
		t.Fatalf("a failed first run is failing: %+v", status)
	}
	failed := false
	for _, line := range logLines(t, logs) {
		if line["event"] == "auto_backup_failed" && line["level"] == "ERROR" && line["error"] == status.LastAutoBackupFailure.Error {
			failed = true
		}
	}
	if !failed {
		t.Fatalf("failure must be logged as a structured line: %s", logs.String())
	}

	env.repairBackupStorage()
	*env.clock = env.clock.Add(time.Hour)
	env.runBackupJob(testJobToken, http.StatusOK)
	status = env.backupStatus()
	if status.AutoBackupHealth != store.AutoBackupHealthy || *status.AutoBackupDaysWithoutSuccess != 0 || status.LastAutoBackupFailure == nil {
		t.Fatalf("success clears the alarm but keeps the last reason: %+v", status)
	}

	*env.clock = env.clock.Add(24 * time.Hour)
	if status = env.backupStatus(); status.AutoBackupHealth != store.AutoBackupHealthy || *status.AutoBackupDaysWithoutSuccess != 1 {
		t.Fatalf("one missed day is tolerated: %+v", status)
	}
	*env.clock = env.clock.Add(24 * time.Hour)
	if status = env.backupStatus(); status.AutoBackupHealth != store.AutoBackupStale || *status.AutoBackupDaysWithoutSuccess != 2 {
		t.Fatalf("two Taipei days without success is stale: %+v", status)
	}

	env.breakBackupStorage()
	request, err := http.NewRequest(http.MethodPost, env.server.URL+"/api/jobs/daily-digest", nil)
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set(jobTokenHeader, testJobToken)
	var response dailyDigestResponse
	env.send(request, http.StatusOK, &response)
	status = env.backupStatus()
	if response.Backup != nil || status.AutoBackupHealth != store.AutoBackupFailing || !status.LastAutoBackupFailure.At.Equal(*env.clock) {
		t.Fatalf("digest job failures are recorded too: %+v %+v", response, status)
	}
}
