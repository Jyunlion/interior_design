package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

const BackupReminderDays = 30

type BackupStatus struct {
	LastExportAt     *time.Time `json:"lastExportAt"`
	LastAutoBackupAt *time.Time `json:"lastAutoBackupAt"`
	Due              bool       `json:"due"`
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
	var lastExport, lastAuto, lastChange sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT (SELECT exported_at FROM backup_log WHERE id = 1), (SELECT MAX(created_at) FROM auto_backups), (SELECT MAX(updated_at) FROM cases)`).
		Scan(&lastExport, &lastAuto, &lastChange)
	if err != nil {
		return BackupStatus{}, fmt.Errorf("backup status: %w", err)
	}
	status := BackupStatus{LastExportAt: parseTime(lastExport), LastAutoBackupAt: parseTime(lastAuto)}
	changed := parseTime(lastChange)
	latest := laterTime(status.LastExportAt, status.LastAutoBackupAt)
	switch {
	case changed == nil:
		status.Due = false
	case latest == nil:
		status.Due = true
	default:
		stale := s.Now().Sub(*latest) >= BackupReminderDays*24*time.Hour
		status.Due = stale && changed.After(*latest)
	}
	return status, nil
}

func laterTime(a, b *time.Time) *time.Time {
	if a == nil || (b != nil && b.After(*a)) {
		return b
	}
	return a
}
