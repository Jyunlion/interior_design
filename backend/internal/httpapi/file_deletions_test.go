package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func newStubbornBlobs(t *testing.T, dir string) *stubbornBlobs {
	t.Helper()
	files, err := blob.NewDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	return &stubbornBlobs{Store: files}
}

func leaveFileDeletionsWaiting(tc *testClient, blobs *stubbornBlobs) {
	tc.t.Helper()
	material := tc.newMaterial(store.MaterialInput{Name: "不再用的磚", PhotoIDs: []int64{uploadedPhotoID(tc, "/api/material-photos")}})
	blobs.refuseDelete = true
	tc.do(http.MethodDelete, fmt.Sprintf("/api/materials/%d", material.ID), nil, http.StatusNoContent, nil)
	blobs.refuseDelete = false
}

func fileNamesIn(t *testing.T, rows json.RawMessage) []string {
	t.Helper()
	var decoded []struct {
		FileName string `json:"file_name"`
	}
	if err := json.Unmarshal(rows, &decoded); err != nil {
		t.Fatal(err)
	}
	names := make([]string, len(decoded))
	for i, row := range decoded {
		names[i] = row.FileName
	}
	return names
}

func missingFiles(dir string, names []string) []string {
	missing := []string{}
	for _, name := range names {
		if _, err := os.Stat(filepath.Join(dir, name)); err != nil {
			missing = append(missing, name)
		}
	}
	return missing
}

func filesLeft(t *testing.T, dir string) []string {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	names := []string{}
	for _, entry := range entries {
		if !entry.IsDir() {
			names = append(names, entry.Name())
		}
	}
	return names
}

func (tc *testClient) caseWithFiles() int64 {
	tc.t.Helper()
	caseID := tc.newCase("刪除宅")
	photo := tc.uploadPhoto(caseID)
	tc.do(http.MethodGet, fmt.Sprintf("/api/photos/%d?size=thumb", photo.ID), nil, http.StatusOK, nil)
	tc.uploadDocument(caseID, map[string]string{"title": "平面配置圖", "category": "drawing"}, "application/pdf", "%PDF-1", http.StatusCreated)
	return caseID
}

func TestFilesOfADeletedCaseAreDeletedOnceStorageWorksAgain(t *testing.T) {
	t.Parallel()
	var blobs *stubbornBlobs
	env := newBackupTestEnvWithPhotos(t, func(files blob.Store) blob.Store {
		blobs = &stubbornBlobs{Store: files}
		return blobs
	})
	env.login()
	caseID := env.caseWithFiles()
	blobs.refuseDelete = true
	env.deleteCase(caseID)

	failed := env.runBackupJob(testJobToken, http.StatusOK)
	if failed.FileDeletions == nil || failed.FileDeletions.Deleted != 0 || failed.FileDeletions.Waiting == 0 {
		t.Fatalf("while storage refuses, the job reports what still waits: %+v", failed.FileDeletions)
	}
	blobs.refuseDelete = false
	*env.clock = env.clock.Add(24 * time.Hour)
	retried := env.runBackupJob(testJobToken, http.StatusOK)
	if retried.FileDeletions == nil || *retried.FileDeletions != (store.FileDeletions{Deleted: failed.FileDeletions.Waiting}) {
		t.Fatalf("retried: %+v, want all %d deleted", retried.FileDeletions, failed.FileDeletions.Waiting)
	}
	if left := filesLeft(t, env.blobsDir); len(left) != 0 {
		t.Fatalf("files of the deleted case are still stored: %v", left)
	}
}

type hangUpBlobs struct {
	blob.Store
	hangUp context.CancelFunc
}

func (b *hangUpBlobs) Delete(ctx context.Context, name string) error {
	if b.hangUp != nil {
		b.hangUp()
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	return b.Store.Delete(ctx, name)
}

func TestFilesAreDeletedEvenWhenThePhoneHangsUp(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	files, err := blob.NewDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	blobs := &hangUpBlobs{Store: files}
	tc := newTestClientWithStore(t, storetest.OpenWithPhotos(t, blobs))
	tc.login()
	caseID := tc.caseWithFiles()
	documentsOnly := tc.newCase("留著的案子")
	document := tc.uploadDocument(documentsOnly, map[string]string{"title": "水電圖", "category": "drawing"}, "application/pdf", "%PDF-1", http.StatusCreated)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)

	for label, remove := range map[string]func(context.Context) error{
		"case":     func(ctx context.Context) error { return tc.store.DeleteCase(ctx, caseID) },
		"document": func(ctx context.Context) error { return tc.store.DeleteDocument(ctx, document.ID) },
	} {
		ctx, hangUp := context.WithCancel(t.Context())
		blobs.hangUp = hangUp
		if err := remove(ctx); err != nil {
			t.Fatalf("%s: %v", label, err)
		}
		hangUp()
	}
	if left := filesLeft(t, dir); len(left) != 0 {
		t.Fatalf("files left behind: %s", strings.Join(left, " "))
	}
	if waiting, err := tc.store.RetryFileDeletions(t.Context()); err != nil || waiting != (store.FileDeletions{}) {
		t.Fatalf("nothing should wait: %+v %v", waiting, err)
	}
}
