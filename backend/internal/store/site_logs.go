package store

import (
	"context"
	"fmt"
	"strings"
	"time"
)

const logDateLayout = "2006-01-02"

type SiteLogInput struct {
	LogDate       string  `json:"logDate"`
	Summary       string  `json:"summary"`
	ConcealedWork bool    `json:"concealedWork"`
	PhotoIDs      []int64 `json:"photoIds"`
}

type SiteLog struct {
	ID            int64     `json:"id"`
	CaseID        int64     `json:"caseId"`
	LogDate       string    `json:"logDate"`
	Summary       string    `json:"summary"`
	ConcealedWork bool      `json:"concealedWork"`
	PhotoIDs      []int64   `json:"photoIds"`
	CreatedAt     time.Time `json:"createdAt"`
}

func (input SiteLogInput) normalized() (SiteLogInput, error) {
	input.Summary = strings.TrimSpace(input.Summary)
	if _, err := time.Parse(logDateLayout, input.LogDate); err != nil {
		return input, fmt.Errorf("%w: log date must be YYYY-MM-DD", ErrInvalid)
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
		`INSERT INTO site_logs (case_id, log_date, summary, concealed_work, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id`,
		caseID, input.LogDate, input.Summary, boolToInt(input.ConcealedWork), now).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("insert site log: %w", err)
	}
	if err := attachPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerSiteLog, id); err != nil {
		return 0, err
	}
	return id, touchCase(ctx, tx, caseID, now)
}

func (s *Store) loadSiteLog(ctx context.Context, id int64) (SiteLog, error) {
	var log SiteLog
	var concealed int
	var createdAt string
	err := s.db.QueryRowContext(ctx,
		`SELECT id, case_id, log_date, summary, concealed_work, created_at FROM site_logs WHERE id = ?`, id).
		Scan(&log.ID, &log.CaseID, &log.LogDate, &log.Summary, &concealed, &createdAt)
	if err != nil {
		return SiteLog{}, notFoundIfNoRows(err)
	}
	log.ConcealedWork = concealed == 1
	log.CreatedAt = mustParseTime(createdAt)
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
	rows, err := s.db.QueryContext(ctx,
		`SELECT id FROM site_logs WHERE case_id = ? ORDER BY log_date DESC, id DESC`, caseID)
	if err != nil {
		return nil, fmt.Errorf("list site logs: %w", err)
	}
	ids, err := collectIDs(rows)
	if err != nil {
		return nil, err
	}
	logs := make([]SiteLog, 0, len(ids))
	for _, id := range ids {
		log, err := s.loadSiteLog(ctx, id)
		if err != nil {
			return nil, err
		}
		logs = append(logs, log)
	}
	return logs, nil
}
