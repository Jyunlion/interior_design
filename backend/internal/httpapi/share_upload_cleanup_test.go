package httpapi

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type stubbornBlobs struct {
	blob.Store
	refuseDelete bool
}

func (b *stubbornBlobs) Delete(ctx context.Context, name string) error {
	if b.refuseDelete && !strings.HasPrefix(name, "backups/") {
		return errors.New("bucket unavailable")
	}
	return b.Store.Delete(ctx, name)
}

func (env backupTestEnv) photoFile(table string, id int64) string {
	env.t.Helper()
	var name string
	if err := env.db.QueryRow(`SELECT file_name FROM `+table+` WHERE id = $1`, id).Scan(&name); err != nil {
		env.t.Fatalf("file of %s %d: %v", table, id, err)
	}
	return name
}

func (env backupTestEnv) uploadExists(table string, id int64, fileName string) bool {
	env.t.Helper()
	var rows int
	if err := env.db.QueryRow(`SELECT COUNT(*) FROM `+table+` WHERE id = $1`, id).Scan(&rows); err != nil {
		env.t.Fatal(err)
	}
	_, statErr := os.Stat(filepath.Join(env.blobsDir, fileName))
	if (rows == 1) != (statErr == nil) {
		env.t.Fatalf("%s %d: row present %v but file present %v", table, id, rows == 1, statErr == nil)
	}
	return rows == 1
}

type trackedUpload struct {
	label string
	table string
	id    int64
	file  string
}

func (env backupTestEnv) track(label, table string, id int64) trackedUpload {
	return trackedUpload{label: label, table: table, id: id, file: env.photoFile(table, id)}
}

func TestDailyJobDeletesShareUploadsLeftUnattachedForSevenDays(t *testing.T) {
	t.Parallel()
	env := newBackupTestEnv(t)
	env.login()
	*env.clock = time.Date(2026, 12, 15, 2, 0, 0, 0, time.UTC)
	visitor := env.anonymous()
	caseID := env.newCase("清理測試")
	var progress shareLinkResponse
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	crewToken := env.crewLink(caseID, "水電")
	pipes := env.assignWithPhotos(caseID, store.CrewAssignmentInput{Trade: "防水", StartsOn: "2026-12-10", EndsOn: "2026-12-11"}, "防水層與轉角")
	pipesPath := fmt.Sprintf("/api/share/%s/photo-items/%d/photos", env.assignmentLink(pipes.ID), pipes.PhotoItems[0].ID)
	intake := env.newIntake("", "")

	designerStray := env.uploadPhoto(caseID)
	clientPending := uploadedPhotoID(visitor, "/api/share/"+progress.Token+"/photos")
	clientAttached := uploadedPhotoID(visitor, "/api/share/"+progress.Token+"/photos")
	visitor.do(http.MethodPost, "/api/share/"+progress.Token+"/requests",
		store.ClientRequestInput{Description: "想加插座", Name: "陳先生", PhotoIDs: []int64{clientAttached}}, http.StatusCreated, nil)
	crewRequestPending := uploadedPhotoID(visitor, "/api/share/"+crewToken+"/crew-request-photos")
	crewIssuePending := uploadedPhotoID(visitor, "/api/share/"+crewToken+"/crew-issue-photos")
	crewIssueReported := uploadedPhotoID(visitor, "/api/share/"+crewToken+"/crew-issue-photos")
	visitor.do(http.MethodPost, "/api/share/"+crewToken+"/crew-issues",
		store.CrewIssueInput{Name: "李師傅", Description: "牆內漏水", PhotoIDs: []int64{crewIssueReported}}, http.StatusCreated, nil)
	crewClaimPending := uploadedPhotoID(visitor, "/api/share/"+crewToken+"/crew-claim-photos")
	crewKept := uploadedPhotoID(visitor, "/api/share/"+crewToken+"/crew-photos")
	crewDropped := uploadedPhotoID(visitor, "/api/share/"+crewToken+"/crew-photos")
	crewHandoff := uploadedPhotoID(visitor, "/api/share/"+crewToken+"/crew-photos")
	visitor.do(http.MethodPost, "/api/share/"+crewToken+"/done",
		map[string]any{"name": "李師傅", "photoIds": []int64{crewKept}, "handoffPhotoIds": []int64{crewHandoff}}, http.StatusOK, nil)
	concealed := uploadedPhotoID(visitor, pipesPath)
	detached := uploadedPhotoID(visitor, pipesPath)
	env.do(http.MethodDelete, fmt.Sprintf("/api/photo-items/%d/photos/%d", pipes.PhotoItems[0].ID, detached), nil, http.StatusOK, nil)
	materialUnsaved := uploadedPhotoID(env.testClient, "/api/material-photos")
	env.fetchStatus(fmt.Sprintf("/api/material-photos/%d?size=thumb", materialUnsaved), http.StatusOK)
	material := env.newMaterial(store.MaterialInput{Name: "地磚", PhotoIDs: []int64{uploadedPhotoID(env.testClient, "/api/material-photos")}})
	inspirationUnsaved := env.uploadInspiration("never saved")
	inspirationSaved := env.newInspiration("saved", store.InspirationBatchInput{Room: "living"})
	portfolioUnsaved := env.uploadFileTo("/api/portfolio/photos", "image/png", encodedPNG(t, 20, 10), http.StatusCreated)
	borrowedUnsaved := uploadedPhotoID(env.testClient, "/api/borrowed-sample-photos")
	borrowed := env.borrow(store.BorrowedSamplesInput{BorrowedPlaceInput: store.BorrowedPlaceInput{Vendor: "冠軍建材", ReturnOn: "2026-12-29"}, Samples: []store.BorrowedPieceInput{{PhotoID: uploadedPhotoID(env.testClient, "/api/borrowed-sample-photos")}}})[0]
	intakeUnkept := uploadedPhotoID(visitor, "/api/share/"+intake.Token+"/intake-photos")

	stale := []trackedUpload{
		env.track("client pending", "photos", clientPending),
		env.track("crew request pending", "photos", crewRequestPending),
		env.track("crew claim pending", "photos", crewClaimPending),
		env.track("crew issue pending", "photos", crewIssuePending),
		env.track("crew photo dropped at done", "photos", crewDropped),
		env.track("concealed work photo the designer removed", "photos", detached),
		env.track("intake photo never submitted", "client_intake_photos", intakeUnkept),
		env.track("library photo never saved", "material_photos", materialUnsaved),
		env.track("borrowed sample photo never saved", "borrowed_sample_photos", borrowedUnsaved),
		env.track("inspiration never saved", "inspirations", inspirationUnsaved),
		env.track("portfolio photo never saved", "portfolio_photos", portfolioUnsaved),
	}
	kept := []trackedUpload{
		env.track("designer stray upload", "photos", designerStray.ID),
		env.track("client photo attached to request", "photos", clientAttached),
		env.track("crew photo kept at done", "photos", crewKept),
		env.track("crew handoff photo", "photos", crewHandoff),
		env.track("crew issue photo", "photos", crewIssueReported),
		env.track("concealed work photo", "photos", concealed),
		env.track("borrowed sample photo", "borrowed_sample_photos", borrowed.PhotoID),
		env.track("library material photo", "material_photos", material.PhotoIDs[0]),
		env.track("saved inspiration", "inspirations", inspirationSaved.ID),
	}

	*env.clock = env.clock.Add(6 * 24 * time.Hour)
	recent := env.track("client upload six days old at cleanup", "photos", uploadedPhotoID(visitor, "/api/share/"+progress.Token+"/photos"))
	kept = append(kept, recent)
	if result := env.runBackupJob(testJobToken, http.StatusOK); result.ShareUploads == nil || *result.ShareUploads != (store.ShareUploadCleanup{}) {
		t.Fatalf("six days in nothing is stale: %+v", result.ShareUploads)
	}

	*env.clock = env.clock.Add(24*time.Hour + time.Minute)
	result := env.runBackupJob(testJobToken, http.StatusOK)
	want := store.ShareUploadCleanup{Photos: 6, IntakePhotos: 1, MaterialPhotos: 1, Inspirations: 1, PortfolioPhotos: 1, BorrowedPhotos: 1}
	if result.ShareUploads == nil || *result.ShareUploads != want {
		t.Fatalf("cleanup summary: %+v, want %+v", result.ShareUploads, want)
	}
	for _, upload := range stale {
		if env.uploadExists(upload.table, upload.id, upload.file) {
			t.Errorf("%s should be deleted", upload.label)
		}
	}
	for _, upload := range kept {
		if !env.uploadExists(upload.table, upload.id, upload.file) {
			t.Errorf("%s should stay", upload.label)
		}
	}
	*env.clock = env.clock.Add(time.Minute)
	if again := env.runBackupJob(testJobToken, http.StatusOK); *again.ShareUploads != (store.ShareUploadCleanup{}) {
		t.Fatalf("second run should find nothing: %+v", again.ShareUploads)
	}
}

func TestShareUploadCleanupKeepsRowWhenFileDeleteFails(t *testing.T) {
	t.Parallel()
	blobs := &stubbornBlobs{}
	env := newBackupTestEnvWithPhotos(t, func(photos blob.Store) blob.Store {
		blobs.Store = photos
		return blobs
	})
	env.login()
	visitor := env.anonymous()
	caseID := env.newCase("刪檔失敗")
	var progress shareLinkResponse
	env.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	pending := env.track("client pending", "photos", uploadedPhotoID(visitor, "/api/share/"+progress.Token+"/photos"))

	*env.clock = env.clock.Add(8 * 24 * time.Hour)
	blobs.refuseDelete = true
	result := env.runBackupJob(testJobToken, http.StatusOK)
	if *result.ShareUploads != (store.ShareUploadCleanup{FailedFiles: 1}) {
		t.Fatalf("failed delete summary: %+v", result.ShareUploads)
	}
	if !env.uploadExists(pending.table, pending.id, pending.file) {
		t.Fatal("row and file should stay when the file cannot be deleted")
	}

	blobs.refuseDelete = false
	*env.clock = env.clock.Add(time.Minute)
	result = env.runBackupJob(testJobToken, http.StatusOK)
	if *result.ShareUploads != (store.ShareUploadCleanup{Photos: 1}) {
		t.Fatalf("retry summary: %+v", result.ShareUploads)
	}
	if env.uploadExists(pending.table, pending.id, pending.file) {
		t.Fatal("retry should delete the upload")
	}
}
