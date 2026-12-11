package store

import (
	"context"
	"errors"
	"fmt"
	"io"
	"path"
	"regexp"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
)

const (
	AutoBackupPrefix   = "backups/"
	AutoBackupKeepDays = 30
)

const autoBackupErrorLimit = 300

var credentialInURL = regexp.MustCompile(`://[^/@\s]+@`)

type AutoBackupFailure struct {
	At    time.Time `json:"at"`
	Error string    `json:"error"`
}

type AutoBackup struct {
	ID        int64     `json:"id"`
	FileName  string    `json:"fileName"`
	SizeBytes int64     `json:"sizeBytes"`
	CreatedAt time.Time `json:"createdAt"`
	blobName  string
}

func IsAutoBackupBlob(name string) bool {
	return strings.HasPrefix(path.Clean("/"+name), "/"+AutoBackupPrefix)
}

func (s *Store) openServableBlob(ctx context.Context, name string) (io.ReadCloser, int64, error) {
	if IsAutoBackupBlob(name) {
		return nil, 0, blob.ErrNotFound
	}
	return s.photos.Open(ctx, name)
}

func (s *Store) SaveAutoBackup(ctx context.Context, fileName string, data []byte) (AutoBackup, error) {
	if fileName == "" || strings.Contains(fileName, "/") {
		return AutoBackup{}, fmt.Errorf("%w: backup file name", ErrInvalid)
	}
	name := AutoBackupPrefix + fileName
	if err := s.photos.Delete(ctx, name); err != nil {
		return AutoBackup{}, fmt.Errorf("replace auto backup: %w", err)
	}
	if err := s.photos.Put(ctx, name, "application/gzip", data); err != nil {
		return AutoBackup{}, fmt.Errorf("store auto backup: %w", err)
	}
	backup := AutoBackup{FileName: fileName, SizeBytes: int64(len(data)), CreatedAt: s.Now(), blobName: name}
	err := s.db.QueryRowContext(ctx,
		`INSERT INTO auto_backups (blob_name, size_bytes, created_at) VALUES (?, ?, ?)
		 ON CONFLICT (blob_name) DO UPDATE SET size_bytes = EXCLUDED.size_bytes, created_at = EXCLUDED.created_at
		 RETURNING id`,
		name, backup.SizeBytes, formatTime(backup.CreatedAt)).Scan(&backup.ID)
	if err != nil {
		return AutoBackup{}, fmt.Errorf("record auto backup: %w", err)
	}
	return backup, nil
}

func (s *Store) PruneAutoBackups(ctx context.Context) (int, error) {
	cutoff := formatTime(s.Now().Add(-AutoBackupKeepDays * 24 * time.Hour))
	old, err := s.queryAutoBackups(ctx, `WHERE created_at < ? ORDER BY created_at`, cutoff)
	if err != nil {
		return 0, err
	}
	for i, backup := range old {
		if err := s.photos.Delete(ctx, backup.blobName); err != nil {
			return i, fmt.Errorf("delete auto backup: %w", err)
		}
		if _, err := s.db.ExecContext(ctx, `DELETE FROM auto_backups WHERE id = ?`, backup.ID); err != nil {
			return i, fmt.Errorf("forget auto backup: %w", err)
		}
	}
	return len(old), nil
}

func (s *Store) LatestAutoBackup(ctx context.Context) (AutoBackup, error) {
	backups, err := s.queryAutoBackups(ctx, `ORDER BY created_at DESC, id DESC LIMIT 1`)
	if err != nil {
		return AutoBackup{}, err
	}
	if len(backups) == 0 {
		return AutoBackup{}, ErrNotFound
	}
	return backups[0], nil
}

func (s *Store) OpenAutoBackup(ctx context.Context, backup AutoBackup) (io.ReadCloser, int64, error) {
	reader, size, err := s.photos.Open(ctx, backup.blobName)
	if errors.Is(err, blob.ErrNotFound) {
		return nil, 0, ErrNotFound
	}
	if err != nil {
		return nil, 0, fmt.Errorf("open auto backup: %w", err)
	}
	return reader, size, nil
}

func (s *Store) queryAutoBackups(ctx context.Context, clause string, args ...any) ([]AutoBackup, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, blob_name, size_bytes, created_at FROM auto_backups `+clause, args...)
	if err != nil {
		return nil, fmt.Errorf("list auto backups: %w", err)
	}
	defer func() { _ = rows.Close() }()
	backups := []AutoBackup{}
	for rows.Next() {
		var backup AutoBackup
		var createdAt string
		if err := rows.Scan(&backup.ID, &backup.blobName, &backup.SizeBytes, &createdAt); err != nil {
			return nil, fmt.Errorf("scan auto backup: %w", err)
		}
		backup.FileName = strings.TrimPrefix(backup.blobName, AutoBackupPrefix)
		backup.CreatedAt = mustParseTime(createdAt)
		backups = append(backups, backup)
	}
	return backups, rows.Err()
}

func AutoBackupErrorSummary(err error) string {
	summary := credentialInURL.ReplaceAllString(err.Error(), "://***@")
	if runes := []rune(summary); len(runes) > autoBackupErrorLimit {
		summary = string(runes[:autoBackupErrorLimit]) + "…"
	}
	return summary
}

func (s *Store) RecordAutoBackupFailure(ctx context.Context, summary string) (AutoBackupFailure, error) {
	failure := AutoBackupFailure{At: s.Now(), Error: summary}
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO auto_backup_failures (id, failed_at, error) VALUES (1, ?, ?)
		 ON CONFLICT (id) DO UPDATE SET failed_at = EXCLUDED.failed_at, error = EXCLUDED.error`,
		formatTime(failure.At), summary)
	if err != nil {
		return AutoBackupFailure{}, fmt.Errorf("record auto backup failure: %w", err)
	}
	return failure, nil
}
