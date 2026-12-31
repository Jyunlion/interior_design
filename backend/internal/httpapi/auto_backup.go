package httpapi

import (
	"bytes"
	"compress/gzip"
	"context"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type autoBackupResult struct {
	FileName  string `json:"fileName"`
	SizeBytes int64  `json:"sizeBytes"`
	Pruned    int    `json:"pruned"`

	ShareUploads  *store.ShareUploadCleanup `json:"shareUploads,omitempty"`
	FileDeletions *store.FileDeletions      `json:"fileDeletions,omitempty"`
}

func (a *api) registerAutoBackup(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/jobs/daily-backup", a.dailyBackup)
	mux.HandleFunc("GET /api/backups/latest", a.requireDesigner(a.downloadLatestAutoBackup))
}

func (a *api) dailyBackup(w http.ResponseWriter, r *http.Request) {
	if !a.validJobToken(r.Header.Get(jobTokenHeader)) {
		writeError(w, http.StatusUnauthorized, "unauthenticated", "invalid job token")
		return
	}
	result, err := a.runAutoBackup(r.Context())
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}

func (a *api) runAutoBackup(ctx context.Context) (autoBackupResult, error) {
	result, err := a.saveAutoBackup(ctx)
	if err != nil {
		a.reportAutoBackupFailure(ctx, err)
		return result, err
	}
	result.ShareUploads = a.pruneStaleShareUploads(ctx)
	result.FileDeletions = a.retryFileDeletions(ctx)
	return result, nil
}

func (a *api) retryFileDeletions(ctx context.Context) *store.FileDeletions {
	result, err := a.store.RetryFileDeletions(ctx)
	if err != nil {
		slog.Error("retry of file deletions failed", "event", "file_deletion_failed", "error", err)
		return nil
	}
	level := slog.LevelInfo
	if result.Waiting > 0 {
		level = slog.LevelWarn
	}
	slog.Log(ctx, level, "file deletions retried", "event", "file_deletion", "deleted", result.Deleted, "waiting", result.Waiting)
	return &result
}

func (a *api) pruneStaleShareUploads(ctx context.Context) *store.ShareUploadCleanup {
	cleanup, err := a.store.PruneStaleShareUploads(ctx)
	if err != nil {
		slog.Error("stale share upload cleanup failed", "event", "share_upload_cleanup_failed",
			"photos", cleanup.Photos, "intake_photos", cleanup.IntakePhotos, "material_photos", cleanup.MaterialPhotos, "inspirations", cleanup.Inspirations, "portfolio_photos", cleanup.PortfolioPhotos, "borrowed_photos", cleanup.BorrowedPhotos, "failed_files", cleanup.FailedFiles, "error", err)
		return nil
	}
	slog.Info("stale share upload cleanup finished", "event", "share_upload_cleanup",
		"photos", cleanup.Photos, "intake_photos", cleanup.IntakePhotos, "material_photos", cleanup.MaterialPhotos, "inspirations", cleanup.Inspirations, "portfolio_photos", cleanup.PortfolioPhotos, "borrowed_photos", cleanup.BorrowedPhotos, "failed_files", cleanup.FailedFiles)
	return &cleanup
}

func (a *api) reportAutoBackupFailure(ctx context.Context, cause error) {
	summary := store.AutoBackupErrorSummary(cause)
	slog.Error("daily backup failed", "event", "auto_backup_failed", "error", summary)
	if _, err := a.store.RecordAutoBackupFailure(context.WithoutCancel(ctx), summary); err != nil {
		slog.Error("record daily backup failure", "event", "auto_backup_failure_unrecorded", "error", store.AutoBackupErrorSummary(err))
	}
}

func (a *api) saveAutoBackup(ctx context.Context) (autoBackupResult, error) {
	exportedAt := a.store.Now()
	data, err := a.gzipFullExport(ctx, exportedAt)
	if err != nil {
		return autoBackupResult{}, err
	}
	fileName := "interior-design-backup-" + exportedAt.In(taipei).Format("20060102") + ".json.gz"
	saved, err := a.store.SaveAutoBackup(ctx, fileName, data)
	if err != nil {
		return autoBackupResult{}, err
	}
	pruned, err := a.store.PruneAutoBackups(ctx)
	if err != nil {
		return autoBackupResult{}, err
	}
	slog.Info("daily backup finished", "file", saved.FileName, "bytes", saved.SizeBytes, "pruned", pruned)
	return autoBackupResult{FileName: saved.FileName, SizeBytes: saved.SizeBytes, Pruned: pruned}, nil
}

func (a *api) gzipFullExport(ctx context.Context, exportedAt time.Time) ([]byte, error) {
	var buffer bytes.Buffer
	writer := gzip.NewWriter(&buffer)
	if err := a.writeFullExport(ctx, writer, exportedAt); err != nil {
		return nil, err
	}
	if err := writer.Close(); err != nil {
		return nil, fmt.Errorf("compress backup: %w", err)
	}
	return buffer.Bytes(), nil
}

func (a *api) downloadLatestAutoBackup(w http.ResponseWriter, r *http.Request) {
	backup, err := a.store.LatestAutoBackup(r.Context())
	if err != nil {
		writeStoreError(w, err)
		return
	}
	reader, size, err := a.store.OpenAutoBackup(r.Context(), backup)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	defer func() { _ = reader.Close() }()
	w.Header().Set("Content-Type", "application/gzip")
	w.Header().Set("Content-Length", strconv.FormatInt(size, 10))
	w.Header().Set("Content-Disposition", `attachment; filename="`+backup.FileName+`"`)
	w.Header().Set("Cache-Control", "no-store")
	if _, err := io.Copy(w, reader); err != nil {
		slog.Error("send auto backup", "error", err)
	}
}
