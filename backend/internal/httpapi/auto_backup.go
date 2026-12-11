package httpapi

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type autoBackupResult struct {
	FileName  string `json:"fileName"`
	SizeBytes int64  `json:"sizeBytes"`
	Pruned    int    `json:"pruned"`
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
	}
	return result, err
}

func (a *api) reportAutoBackupFailure(ctx context.Context, cause error) {
	summary := store.AutoBackupErrorSummary(cause)
	slog.Error("daily backup failed", "event", "auto_backup_failed", "error", summary)
	if _, err := a.store.RecordAutoBackupFailure(context.WithoutCancel(ctx), summary); err != nil {
		slog.Error("record daily backup failure", "event", "auto_backup_failure_unrecorded", "error", store.AutoBackupErrorSummary(err))
	}
}

func (a *api) saveAutoBackup(ctx context.Context) (autoBackupResult, error) {
	export, err := a.buildFullExport(ctx)
	if err != nil {
		return autoBackupResult{}, err
	}
	data, err := gzipJSON(export)
	if err != nil {
		return autoBackupResult{}, err
	}
	fileName := "interior-design-backup-" + export.ExportedAt.In(taipei).Format("20060102") + ".json.gz"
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

func gzipJSON(value any) ([]byte, error) {
	var buffer bytes.Buffer
	writer := gzip.NewWriter(&buffer)
	if err := json.NewEncoder(writer).Encode(value); err != nil {
		return nil, fmt.Errorf("encode backup: %w", err)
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
