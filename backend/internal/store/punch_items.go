package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
)

type PunchStatus string

const (
	PunchOpen  PunchStatus = "open"
	PunchFixed PunchStatus = "fixed"
)

const ShareAcceptance ShareKind = "acceptance"

type PunchItemInput struct {
	Location    string  `json:"location"`
	Description string  `json:"description"`
	Trade       string  `json:"trade"`
	PhotoIDs    []int64 `json:"photoIds"`
}

type PunchItem struct {
	ID          int64       `json:"id"`
	CaseID      int64       `json:"caseId"`
	Location    string      `json:"location"`
	Description string      `json:"description"`
	Trade       string      `json:"trade"`
	Status      PunchStatus `json:"status"`
	CreatedAt   time.Time   `json:"createdAt"`
	FixedAt     *time.Time  `json:"fixedAt"`
	PhotoIDs    []int64     `json:"photoIds"`
}

func (input PunchItemInput) normalized() (PunchItemInput, error) {
	input.Location = strings.TrimSpace(input.Location)
	input.Description = strings.TrimSpace(input.Description)
	input.Trade = strings.TrimSpace(input.Trade)
	if input.Description == "" {
		return input, fmt.Errorf("%w: punch item description is required", ErrInvalid)
	}
	return input, nil
}

func (s *Store) ListPunchItems(ctx context.Context, caseID int64) ([]PunchItem, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT id FROM punch_items WHERE case_id = ? ORDER BY CASE WHEN status = ? THEN 0 ELSE 1 END, id`, caseID, PunchOpen)
	if err != nil {
		return nil, fmt.Errorf("list punch items: %w", err)
	}
	ids, err := collectIDs(rows)
	if err != nil {
		return nil, err
	}
	items := make([]PunchItem, 0, len(ids))
	for _, id := range ids {
		item, err := s.GetPunchItem(ctx, id)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, nil
}

func (s *Store) GetPunchItem(ctx context.Context, id int64) (PunchItem, error) {
	var item PunchItem
	var createdAt string
	var fixedAt sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT id, case_id, location, description, trade, status, created_at, fixed_at FROM punch_items WHERE id = ?`, id).
		Scan(&item.ID, &item.CaseID, &item.Location, &item.Description, &item.Trade, &item.Status, &createdAt, &fixedAt)
	if err != nil {
		return PunchItem{}, notFoundIfNoRows(err)
	}
	item.CreatedAt = mustParseTime(createdAt)
	item.FixedAt = parseTime(fixedAt)
	item.PhotoIDs, err = photoIDsFor(ctx, s.db, photoOwnerPunchItem, id)
	if err != nil {
		return PunchItem{}, err
	}
	return item, nil
}

func (s *Store) CreatePunchItem(ctx context.Context, caseID int64, input PunchItemInput) (PunchItem, error) {
	input, err := input.normalized()
	if err != nil {
		return PunchItem{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		now := s.timestamp()
		err := tx.QueryRowContext(ctx,
			`INSERT INTO punch_items (case_id, location, description, trade, status, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
			caseID, input.Location, input.Description, input.Trade, PunchOpen, now).Scan(&id)
		if err != nil {
			return fmt.Errorf("insert punch item: %w", err)
		}
		if err := attachPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerPunchItem, id); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return PunchItem{}, err
	}
	return s.GetPunchItem(ctx, id)
}

func (s *Store) UpdatePunchItem(ctx context.Context, id int64, input PunchItemInput) (PunchItem, error) {
	input, err := input.normalized()
	if err != nil {
		return PunchItem{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, err := punchItemCase(ctx, tx, id)
		if err != nil {
			return err
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`UPDATE punch_items SET location = ?, description = ?, trade = ? WHERE id = ?`,
			input.Location, input.Description, input.Trade, id); err != nil {
			return fmt.Errorf("update punch item: %w", err)
		}
		if err := detachPunchPhotos(ctx, tx, id); err != nil {
			return err
		}
		if err := attachPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerPunchItem, id); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return PunchItem{}, err
	}
	return s.GetPunchItem(ctx, id)
}

func (s *Store) SetPunchItemFixed(ctx context.Context, id int64, fixed bool) (PunchItem, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		caseID, err := punchItemCase(ctx, tx, id)
		if err != nil {
			return err
		}
		now := s.timestamp()
		status, fixedAt := PunchOpen, sql.NullString{}
		if fixed {
			status, fixedAt = PunchFixed, sql.NullString{String: now, Valid: true}
		}
		if _, err := tx.ExecContext(ctx, `UPDATE punch_items SET status = ?, fixed_at = ? WHERE id = ?`, status, fixedAt, id); err != nil {
			return fmt.Errorf("set punch item status: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return PunchItem{}, err
	}
	return s.GetPunchItem(ctx, id)
}

func (s *Store) DeletePunchItem(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		caseID, err := punchItemCase(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := detachPunchPhotos(ctx, tx, id); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM punch_items WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete punch item: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func (s *Store) AcceptCase(ctx context.Context, caseID int64, by Requester) error {
	name := strings.TrimSpace(by.Name)
	if name == "" {
		return fmt.Errorf("%w: name is required", ErrInvalid)
	}
	return s.inTx(ctx, func(tx *Tx) error {
		var accepted bool
		err := tx.QueryRowContext(ctx, `SELECT accepted_at IS NOT NULL FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&accepted)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if accepted {
			return fmt.Errorf("%w: case is already accepted", ErrWrongState)
		}
		var open int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM punch_items WHERE case_id = ? AND status = ?`, caseID, PunchOpen).Scan(&open); err != nil {
			return fmt.Errorf("count open punch items: %w", err)
		}
		if open > 0 {
			return fmt.Errorf("%w: punch items are still open", ErrWrongState)
		}
		now := s.timestamp()
		_, err = tx.ExecContext(ctx,
			`UPDATE cases SET accepted_at = ?, accepted_by = ?, accepted_ip = ?, accepted_user_agent = ?, updated_at = ? WHERE id = ?`,
			now, name, by.IP, by.UserAgent, now, caseID)
		if err != nil {
			return fmt.Errorf("accept case: %w", err)
		}
		return nil
	})
}

func punchItemCase(ctx context.Context, tx *Tx, id int64) (int64, error) {
	var caseID int64
	if err := tx.QueryRowContext(ctx, `SELECT case_id FROM punch_items WHERE id = ?`, id).Scan(&caseID); err != nil {
		return 0, notFoundIfNoRows(err)
	}
	return caseID, nil
}

func detachPunchPhotos(ctx context.Context, tx *Tx, id int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE photos SET punch_item_id = NULL WHERE punch_item_id = ?`, id); err != nil {
		return fmt.Errorf("detach punch photos: %w", err)
	}
	return nil
}
