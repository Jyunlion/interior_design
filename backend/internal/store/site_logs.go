package store

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"time"
)

const logDateLayout = "2006-01-02"

type SiteLogInput struct {
	LogDate       string  `json:"logDate"`
	Summary       string  `json:"summary"`
	ConcealedWork bool    `json:"concealedWork"`
	PhotoIDs      []int64 `json:"photoIds"`
	StopReason    string  `json:"stopReason"`

	fromIntake bool
}

type SiteLog struct {
	ID            int64     `json:"id"`
	CaseID        int64     `json:"caseId"`
	LogDate       string    `json:"logDate"`
	Summary       string    `json:"summary"`
	ConcealedWork bool      `json:"concealedWork"`
	PhotoIDs      []int64   `json:"photoIds"`
	StopReason    string    `json:"stopReason"`
	FromIntake    bool      `json:"fromIntake,omitempty"`
	CreatedAt     time.Time `json:"createdAt"`
}

func (input SiteLogInput) normalized() (SiteLogInput, error) {
	input.Summary = strings.TrimSpace(input.Summary)
	if _, err := time.Parse(logDateLayout, input.LogDate); err != nil {
		return input, fmt.Errorf("%w: log date must be YYYY-MM-DD", ErrInvalid)
	}
	label, ok := stopReasonLabels[input.StopReason]
	if !ok {
		return input, fmt.Errorf("%w: unknown stop reason", ErrInvalid)
	}
	if input.Summary == "" && input.StopReason != "" {
		input.Summary = "今日停工（" + label + "）"
	}
	if input.Summary == "" {
		return input, fmt.Errorf("%w: summary is required", ErrInvalid)
	}
	if input.ConcealedWork && len(input.PhotoIDs) == 0 {
		return input, fmt.Errorf("%w: concealed work needs at least one photo", ErrInvalid)
	}
	return input, nil
}

func (s *Store) CreateSiteLog(ctx context.Context, caseID int64, input SiteLogInput) (SiteLog, error) {
	input, err := input.normalized()
	if err != nil {
		return SiteLog{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		var err error
		id, err = s.insertSiteLog(ctx, tx, caseID, input)
		return err
	})
	if err != nil {
		return SiteLog{}, err
	}
	return s.loadSiteLog(ctx, id)
}

func (s *Store) insertSiteLog(ctx context.Context, tx *Tx, caseID int64, input SiteLogInput) (int64, error) {
	if err := ensureCaseExists(ctx, tx, caseID); err != nil {
		return 0, err
	}
	now := s.timestamp()
	var id int64
	err := tx.QueryRowContext(ctx,
		`INSERT INTO site_logs (case_id, log_date, summary, concealed_work, stop_reason, from_intake, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		caseID, input.LogDate, input.Summary, boolToInt(input.ConcealedWork), input.StopReason, input.fromIntake, now).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("insert site log: %w", err)
	}
	if err := attachPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerSiteLog, id); err != nil {
		return 0, err
	}
	return id, touchCase(ctx, tx, caseID, now)
}

const siteLogColumns = `id, case_id, log_date, summary, concealed_work, stop_reason, from_intake, created_at`

func scanSiteLog(row interface{ Scan(...any) error }) (SiteLog, error) {
	var log SiteLog
	var concealed int
	var createdAt string
	if err := row.Scan(&log.ID, &log.CaseID, &log.LogDate, &log.Summary, &concealed, &log.StopReason, &log.FromIntake, &createdAt); err != nil {
		return SiteLog{}, err
	}
	log.ConcealedWork = concealed == 1
	log.CreatedAt = mustParseTime(createdAt)
	return log, nil
}

func (s *Store) loadSiteLog(ctx context.Context, id int64) (SiteLog, error) {
	log, err := scanSiteLog(s.db.QueryRowContext(ctx, `SELECT `+siteLogColumns+` FROM site_logs WHERE id = ?`, id))
	if err != nil {
		return SiteLog{}, notFoundIfNoRows(err)
	}
	log.PhotoIDs, err = photoIDsFor(ctx, s.db, photoOwnerSiteLog, id)
	if err != nil {
		return SiteLog{}, err
	}
	return log, nil
}

func (s *Store) ListSiteLogs(ctx context.Context, caseID int64) ([]SiteLog, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	logs, err := s.listSiteLogs(ctx, oneCase(caseID))
	return logs.of(caseID), err
}

func (s *Store) ListProgressSiteLogs(ctx context.Context, caseID int64) ([]SiteLog, error) {
	logs, err := s.ListSiteLogs(ctx, caseID)
	return slices.DeleteFunc(logs, func(log SiteLog) bool { return log.FromIntake }), err
}

func (s *Store) listSiteLogs(ctx context.Context, scope caseScope) (byCase[SiteLog], error) {
	where, args := scope.filter("case_id")
	photos, err := photoIDsByOwner(ctx, s.db, photoOwnerSiteLog, scope)
	if err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+siteLogColumns+` FROM site_logs WHERE `+where+` ORDER BY log_date DESC, id DESC`, args...)
	if err != nil {
		return nil, fmt.Errorf("list site logs: %w", err)
	}
	defer func() { _ = rows.Close() }()
	logs := byCase[SiteLog]{}
	for rows.Next() {
		log, err := scanSiteLog(rows)
		if err != nil {
			return nil, fmt.Errorf("scan site log: %w", err)
		}
		log.PhotoIDs = nonNilIDs(photos[log.ID])
		logs.add(log.CaseID, log)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate site logs: %w", err)
	}
	return logs, nil
}

func (s *Store) UpdateSiteLog(ctx context.Context, id int64, input SiteLogInput) (SiteLog, error) {
	input, err := input.normalized()
	if err != nil {
		return SiteLog{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, err := siteLogCase(ctx, tx, id)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE site_logs SET log_date = ?, summary = ?, concealed_work = ?, stop_reason = ? WHERE id = ?`,
			input.LogDate, input.Summary, boolToInt(input.ConcealedWork), input.StopReason, id); err != nil {
			return fmt.Errorf("update site log: %w", err)
		}
		if err := detachSiteLogPhotos(ctx, tx, id); err != nil {
			return err
		}
		if err := attachPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerSiteLog, id); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return SiteLog{}, err
	}
	return s.loadSiteLog(ctx, id)
}

func (s *Store) DeleteSiteLog(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		caseID, err := siteLogCase(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := detachSiteLogPhotos(ctx, tx, id); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE line_digests SET status = ?, site_log_id = NULL, updated_at = ? WHERE site_log_id = ?`,
			DigestDraft, s.timestamp(), id); err != nil {
			return fmt.Errorf("reopen line digest: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM site_logs WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete site log: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func siteLogCase(ctx context.Context, tx *Tx, id int64) (int64, error) {
	var caseID int64
	if err := tx.QueryRowContext(ctx, `SELECT case_id FROM site_logs WHERE id = ? FOR UPDATE`, id).Scan(&caseID); err != nil {
		return 0, notFoundIfNoRows(err)
	}
	return caseID, nil
}

func detachSiteLogPhotos(ctx context.Context, tx *Tx, id int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE photos SET site_log_id = NULL WHERE site_log_id = ?`, id); err != nil {
		return fmt.Errorf("detach site log photos: %w", err)
	}
	return nil
}
