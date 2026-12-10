package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
)

type RepairStatus string

const (
	RepairOpen    RepairStatus = "open"
	RepairHandled RepairStatus = "handled"
)

const (
	MaxRepairPhotos     = 5
	maxOpenRepairs      = 20
	maxRepairTextLength = 1000
)

type RepairInput struct {
	Location    string  `json:"location"`
	Description string  `json:"description"`
	Name        string  `json:"name"`
	PhotoIDs    []int64 `json:"photoIds"`
}

type RepairRequest struct {
	ID          int64        `json:"id"`
	CaseID      int64        `json:"caseId"`
	Location    string       `json:"location"`
	Description string       `json:"description"`
	Reporter    string       `json:"reporter"`
	Status      RepairStatus `json:"status"`
	CreatedAt   time.Time    `json:"createdAt"`
	HandledAt   *time.Time   `json:"handledAt"`
	PhotoIDs    []int64      `json:"photoIds"`
}

func (input RepairInput) normalized() (RepairInput, error) {
	input.Location = strings.TrimSpace(input.Location)
	input.Description = strings.TrimSpace(input.Description)
	input.Name = strings.TrimSpace(input.Name)
	if input.Description == "" {
		return input, fmt.Errorf("%w: repair description is required", ErrInvalid)
	}
	if input.Name == "" {
		return input, fmt.Errorf("%w: name is required", ErrInvalid)
	}
	if len([]rune(input.Description)) > maxRepairTextLength || len([]rune(input.Location)) > maxRepairTextLength {
		return input, fmt.Errorf("%w: repair text is too long", ErrInvalid)
	}
	if len(input.PhotoIDs) > MaxRepairPhotos {
		return input, fmt.Errorf("%w: too many repair photos", ErrInvalid)
	}
	return input, nil
}

const repairColumns = `id, case_id, location, description, reporter, status, created_at, handled_at`

func scanRepair(row interface{ Scan(...any) error }) (RepairRequest, error) {
	var repair RepairRequest
	var createdAt string
	var handledAt sql.NullString
	if err := row.Scan(&repair.ID, &repair.CaseID, &repair.Location, &repair.Description, &repair.Reporter, &repair.Status, &createdAt, &handledAt); err != nil {
		return RepairRequest{}, err
	}
	repair.CreatedAt = mustParseTime(createdAt)
	repair.HandledAt = parseTime(handledAt)
	return repair, nil
}

func (s *Store) ListRepairs(ctx context.Context, caseID int64) ([]RepairRequest, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	photos, err := photoIDsByOwner(ctx, s.db, photoOwnerRepair, caseID)
	if err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+repairColumns+` FROM repair_requests WHERE case_id = ? ORDER BY CASE WHEN status = ? THEN 0 ELSE 1 END, id DESC`, caseID, RepairOpen)
	if err != nil {
		return nil, fmt.Errorf("list repairs: %w", err)
	}
	defer func() { _ = rows.Close() }()
	repairs := []RepairRequest{}
	for rows.Next() {
		repair, err := scanRepair(rows)
		if err != nil {
			return nil, fmt.Errorf("scan repair: %w", err)
		}
		repair.PhotoIDs = nonNilIDs(photos[repair.ID])
		repairs = append(repairs, repair)
	}
	return repairs, rows.Err()
}

func (s *Store) GetRepair(ctx context.Context, id int64) (RepairRequest, error) {
	repair, err := scanRepair(s.db.QueryRowContext(ctx, `SELECT `+repairColumns+` FROM repair_requests WHERE id = ?`, id))
	if err != nil {
		return RepairRequest{}, notFoundIfNoRows(err)
	}
	repair.PhotoIDs, err = photoIDsFor(ctx, s.db, photoOwnerRepair, id)
	if err != nil {
		return RepairRequest{}, err
	}
	return repair, nil
}

func (c Case) CanReportRepair() bool {
	return c.AcceptedAt != nil || c.WarrantyStart != ""
}

func (s *Store) CreateRepair(ctx context.Context, caseID int64, input RepairInput, by Requester) (RepairRequest, error) {
	input, err := input.normalized()
	if err != nil {
		return RepairRequest{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		var open int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM repair_requests WHERE case_id = ? AND status = ?`, caseID, RepairOpen).Scan(&open); err != nil {
			return fmt.Errorf("count open repairs: %w", err)
		}
		if open >= maxOpenRepairs {
			return fmt.Errorf("%w: too many open repairs", ErrWrongState)
		}
		now := s.timestamp()
		err := tx.QueryRowContext(ctx,
			`INSERT INTO repair_requests (case_id, location, description, reporter, status, created_at, reporter_ip, reporter_user_agent)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			caseID, input.Location, input.Description, input.Name, RepairOpen, now, by.IP, by.UserAgent).Scan(&id)
		if err != nil {
			return fmt.Errorf("insert repair: %w", err)
		}
		if err := attachClientPhotos(ctx, tx, caseID, input.PhotoIDs, id); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return RepairRequest{}, err
	}
	return s.GetRepair(ctx, id)
}

func attachClientPhotos(ctx context.Context, tx *Tx, caseID int64, photoIDs []int64, repairID int64) error {
	for _, photoID := range photoIDs {
		result, err := tx.ExecContext(ctx,
			`UPDATE photos SET repair_request_id = ? WHERE id = ? AND case_id = ? AND client_upload AND repair_request_id IS NULL`,
			repairID, photoID, caseID)
		if err != nil {
			return fmt.Errorf("attach repair photo: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return fmt.Errorf("%w: photo %d does not belong to this case", ErrInvalid, photoID)
		}
	}
	return nil
}

func (s *Store) SetRepairHandled(ctx context.Context, id int64, handled bool) (RepairRequest, error) {
	status, handledAt := RepairOpen, sql.NullString{}
	if handled {
		status, handledAt = RepairHandled, sql.NullString{String: s.timestamp(), Valid: true}
	}
	result, err := s.db.ExecContext(ctx, `UPDATE repair_requests SET status = ?, handled_at = ? WHERE id = ?`, status, handledAt, id)
	if err != nil {
		return RepairRequest{}, fmt.Errorf("update repair: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return RepairRequest{}, ErrNotFound
	}
	return s.GetRepair(ctx, id)
}
