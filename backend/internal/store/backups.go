package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

const BackupReminderDays = 30

type BackupStatus struct {
	LastExportAt *time.Time `json:"lastExportAt"`
	Due          bool       `json:"due"`
}

func (s *Store) RecordBackup(ctx context.Context) error {
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO backup_log (id, exported_at) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET exported_at = EXCLUDED.exported_at`,
		s.timestamp())
	if err != nil {
		return fmt.Errorf("record backup: %w", err)
	}
	return nil
}

func (s *Store) BackupStatus(ctx context.Context) (BackupStatus, error) {
	var lastExport, lastChange sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT (SELECT exported_at FROM backup_log WHERE id = 1), (SELECT MAX(updated_at) FROM cases)`).
		Scan(&lastExport, &lastChange)
	if err != nil {
		return BackupStatus{}, fmt.Errorf("backup status: %w", err)
	}
	status := BackupStatus{LastExportAt: parseTime(lastExport)}
	changed := parseTime(lastChange)
	switch {
	case changed == nil:
		status.Due = false
	case status.LastExportAt == nil:
		status.Due = true
	default:
		stale := s.Now().Sub(*status.LastExportAt) >= BackupReminderDays*24*time.Hour
		status.Due = stale && changed.After(*status.LastExportAt)
	}
	return status, nil
}
