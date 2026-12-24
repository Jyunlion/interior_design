package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const BackupReminderDays = 30

const (
	AutoBackupHealthy   = "ok"
	AutoBackupStale     = "stale"
	AutoBackupFailing   = "failing"
	AutoBackupStaleDays = 2
)

type BackupStatus struct {
	LastExportAt                 *time.Time         `json:"lastExportAt"`
	LastAutoBackupAt             *time.Time         `json:"lastAutoBackupAt"`
	Due                          bool               `json:"due"`
	AutoBackupHealth             string             `json:"autoBackupHealth"`
	AutoBackupDaysWithoutSuccess *int               `json:"autoBackupDaysWithoutSuccess"`
	LastAutoBackupFailure        *AutoBackupFailure `json:"lastAutoBackupFailure"`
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
	var lastExport, lastAuto, lastChange, failedAt, failure sql.NullString
	var worthBackingUp bool
	err := s.db.QueryRowContext(ctx,
		`SELECT (SELECT exported_at FROM backup_log WHERE id = 1), (SELECT MAX(created_at) FROM auto_backups), (SELECT MAX(updated_at) FROM `+realCases+` cases),
		        (SELECT failed_at FROM auto_backup_failures WHERE id = 1), (SELECT error FROM auto_backup_failures WHERE id = 1),
		        EXISTS (SELECT 1 FROM quotes WHERE confirmed_at IS NOT NULL AND `+notOfSample("case_id")+`) OR EXISTS (SELECT 1 FROM design_agreements WHERE confirmed_at IS NOT NULL AND `+notOfSample("case_id")+`) OR EXISTS (SELECT 1 FROM construction_contracts WHERE confirmed_at IS NOT NULL AND `+notOfSample("case_id")+`) OR EXISTS (SELECT 1 FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id WHERE `+notOfSample("m.case_id")+`)`).
		Scan(&lastExport, &lastAuto, &lastChange, &failedAt, &failure, &worthBackingUp)
	if err != nil {
		return BackupStatus{}, fmt.Errorf("backup status: %w", err)
	}
	status := BackupStatus{LastExportAt: parseTime(lastExport), LastAutoBackupAt: parseTime(lastAuto)}
	if at := parseTime(failedAt); at != nil {
		status.LastAutoBackupFailure = &AutoBackupFailure{At: *at, Error: failure.String}
	}
	s.judgeAutoBackupHealth(&status)
	changed := parseTime(lastChange)
	latest := laterTime(status.LastExportAt, status.LastAutoBackupAt)
	switch {
	case changed == nil:
		status.Due = false
	case latest == nil:
		status.Due = worthBackingUp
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

func (s *Store) judgeAutoBackupHealth(status *BackupStatus) {
	status.AutoBackupHealth = AutoBackupHealthy
	if status.LastAutoBackupAt != nil {
		days := taipeiDaysBetween(*status.LastAutoBackupAt, s.Now())
		status.AutoBackupDaysWithoutSuccess = &days
	}
	failure := status.LastAutoBackupFailure
	switch {
	case failure != nil && (status.LastAutoBackupAt == nil || failure.At.After(*status.LastAutoBackupAt)):
		status.AutoBackupHealth = AutoBackupFailing
	case status.AutoBackupDaysWithoutSuccess != nil && *status.AutoBackupDaysWithoutSuccess >= AutoBackupStaleDays:
		status.AutoBackupHealth = AutoBackupStale
	}
}

func taipeiDaysBetween(from, to time.Time) int {
	return int(taipeiDay(to).Sub(taipeiDay(from)).Hours() / 24)
}

func taipeiDay(t time.Time) time.Time {
	local := t.In(domain.Taipei)
	return time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC)
}
