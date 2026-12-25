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

type PunchItemInput struct {
	Location    string  `json:"location"`
	Description string  `json:"description"`
	Trade       string  `json:"trade"`
	PhotoIDs    []int64 `json:"photoIds"`

	Mark *PunchMark `json:"mark,omitempty"`
}

type PunchItem struct {
	ID          int64           `json:"id"`
	CaseID      int64           `json:"caseId"`
	Location    string          `json:"location"`
	Description string          `json:"description"`
	Trade       string          `json:"trade"`
	Status      PunchStatus     `json:"status"`
	CreatedAt   time.Time       `json:"createdAt"`
	FixedAt     *time.Time      `json:"fixedAt"`
	PhotoIDs    []int64         `json:"photoIds"`
	FixReport   *PunchFixReport `json:"fixReport"`

	Mark    *PunchMark    `json:"mark,omitempty"`
	Recheck *PunchRecheck `json:"recheck,omitempty"`

	ReportedFixed bool    `json:"reportedFixed,omitempty"`
	FixedPhotoIDs []int64 `json:"fixedPhotoIds,omitempty"`

	FromClient bool `json:"fromClient,omitempty"`
}

func (input PunchItemInput) normalized() (PunchItemInput, error) {
	input.Location = strings.TrimSpace(input.Location)
	input.Description = strings.TrimSpace(input.Description)
	input.Trade = strings.TrimSpace(input.Trade)
	if input.Description == "" {
		return input, fmt.Errorf("%w: punch item description is required", ErrInvalid)
	}
	var err error
	input.Mark, err = input.Mark.on(input.PhotoIDs)
	return input, err
}

func (s *Store) ListPunchItems(ctx context.Context, caseID int64) ([]PunchItem, error) {
	return listOfCase(ctx, s, caseID, s.listPunchItems)
}

func (s *Store) listPunchItems(ctx context.Context, scope caseScope) (byCase[PunchItem], error) {
	where, args := scope.filter("case_id")
	photos, err := photoIDsByOwner(ctx, s.db, photoOwnerPunchItem, scope)
	if err != nil {
		return nil, err
	}
	fixPhotos, err := photoIDsByOwner(ctx, s.db, photoOwnerPunchFix, scope)
	if err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+punchItemColumns+` FROM punch_items WHERE `+where+` ORDER BY CASE WHEN status = ? THEN 0 ELSE 1 END, id`, append(args, PunchOpen)...)
	if err != nil {
		return nil, fmt.Errorf("list punch items: %w", err)
	}
	defer func() { _ = rows.Close() }()
	items := byCase[PunchItem]{}
	for rows.Next() {
		item, err := scanPunchItem(rows)
		if err != nil {
			return nil, fmt.Errorf("scan punch item: %w", err)
		}
		item.withPhotos(nonNilIDs(photos[item.ID]))
		item.withFixPhotos(fixPhotos[item.ID])
		items.add(item.CaseID, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate punch items: %w", err)
	}
	return items, nil
}

const punchItemColumns = `id, case_id, location, description, trade, status, created_at, fixed_at, fix_reported_at, fix_reported_by, fix_note, mark_photo_id, mark_x, mark_y, recheck_at, recheck_note, recheck_photo_id,
	EXISTS (SELECT 1 FROM defect_reports d WHERE d.punch_item_id = punch_items.id)`

func scanPunchItem(row interface{ Scan(...any) error }, also ...any) (PunchItem, error) {
	var item PunchItem
	var createdAt string
	var fixedAt, fixReportedAt, recheckAt sql.NullString
	var fixBy, fixNote, recheckNote string
	var markPhoto, recheckPhoto sql.NullInt64
	var markX, markY sql.NullFloat64
	if err := row.Scan(append([]any{&item.ID, &item.CaseID, &item.Location, &item.Description, &item.Trade, &item.Status, &createdAt, &fixedAt, &fixReportedAt, &fixBy, &fixNote,
		&markPhoto, &markX, &markY, &recheckAt, &recheckNote, &recheckPhoto, &item.FromClient}, also...)...); err != nil {
		return PunchItem{}, err
	}
	item.CreatedAt = mustParseTime(createdAt)
	item.FixedAt = parseTime(fixedAt)
	if at := parseTime(fixReportedAt); at != nil {
		item.FixReport = &PunchFixReport{By: fixBy, Note: fixNote, At: *at, PhotoIDs: []int64{}}
	}
	if markPhoto.Valid {
		item.Mark = &PunchMark{PhotoID: markPhoto.Int64, X: markX.Float64, Y: markY.Float64}
	}
	if at := parseTime(recheckAt); at != nil {
		item.Recheck = &PunchRecheck{Note: recheckNote, At: *at, PhotoID: recheckPhoto.Int64}
	}
	return item, nil
}

func (s *Store) GetPunchItem(ctx context.Context, id int64) (PunchItem, error) {
	item, err := scanPunchItem(s.db.QueryRowContext(ctx, `SELECT `+punchItemColumns+` FROM punch_items WHERE id = ?`, id))
	if err != nil {
		return PunchItem{}, notFoundIfNoRows(err)
	}
	photos, err := photoIDsFor(ctx, s.db, photoOwnerPunchItem, id)
	if err != nil {
		return PunchItem{}, err
	}
	item.withPhotos(photos)
	fixPhotos, err := photoIDsFor(ctx, s.db, photoOwnerPunchFix, id)
	if err != nil {
		return PunchItem{}, err
	}
	item.withFixPhotos(fixPhotos)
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
		id, err = s.addPunchItem(ctx, tx, caseID, input)
		return err
	})
	if err != nil {
		return PunchItem{}, err
	}
	return answer(s, PunchItem{ID: id}, func() (PunchItem, error) { return s.GetPunchItem(ctx, id) })
}

func (s *Store) addPunchItem(ctx context.Context, tx *Tx, caseID int64, input PunchItemInput) (int64, error) {
	now := s.timestamp()
	var id int64
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO punch_items (case_id, location, description, trade, status, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
		caseID, input.Location, input.Description, input.Trade, PunchOpen, now).Scan(&id); err != nil {
		return 0, fmt.Errorf("insert punch item: %w", err)
	}
	if err := attachPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerPunchItem, id); err != nil {
		return 0, err
	}
	if err := markPunchPhoto(ctx, tx, id, input.Mark); err != nil {
		return 0, err
	}
	if err := clearAcceptanceReminder(ctx, tx, caseID); err != nil {
		return 0, err
	}
	return id, touchCase(ctx, tx, caseID, now)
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
		if err := markPunchPhoto(ctx, tx, id, input.Mark); err != nil {
			return err
		}
		if err := clearAcceptanceReminder(ctx, tx, caseID); err != nil {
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
		return s.settlePunchItem(ctx, tx, id, caseID, fixed)
	})
	if err != nil {
		return PunchItem{}, err
	}
	return s.GetPunchItem(ctx, id)
}

func (s *Store) settlePunchItem(ctx context.Context, tx *Tx, id, caseID int64, fixed bool) error {
	now := s.timestamp()
	status, fixedAt := PunchOpen, sql.NullString{}
	if fixed {
		status, fixedAt = PunchFixed, sql.NullString{String: now, Valid: true}
	} else if err := reopenPunchItem(ctx, tx, id, caseID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE punch_items SET status = ?, fixed_at = ? WHERE id = ?`, status, fixedAt, id); err != nil {
		return fmt.Errorf("set punch item status: %w", err)
	}
	return touchCase(ctx, tx, caseID, now)
}

func reopenPunchItem(ctx context.Context, tx *Tx, id, caseID int64) error {
	if err := clearPunchFixReport(ctx, tx, id); err != nil {
		return err
	}
	return clearAcceptanceReminder(ctx, tx, caseID)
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
		if err := detachPunchFixPhotos(ctx, tx, id); err != nil {
			return err
		}
		if err := reopenReportOfDeletedPunchItem(ctx, tx, id); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM punch_items WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete punch item: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func (s *Store) AcceptCase(ctx context.Context, caseID int64, by Requester) error {
	name, err := signerName(by.Name)
	if err != nil {
		return err
	}
	if err := validateSignature(by.Signature); err != nil {
		return err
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
		if err := ensureLinkSeen(ctx, tx, ShareAcceptance, caseID, by.Seen); err != nil {
			return err
		}
		var open int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM punch_items WHERE case_id = ? AND status = ?`, caseID, PunchOpen).Scan(&open); err != nil {
			return fmt.Errorf("count open punch items: %w", err)
		}
		if open > 0 {
			return fmt.Errorf("%w: punch items are still open", ErrWrongState)
		}
		if err := ensureDefectReportsAnswered(ctx, tx, caseID); err != nil {
			return err
		}
		if err := s.ensureWorkFinished(ctx, tx, caseID); err != nil {
			return err
		}
		now := s.timestamp()
		_, err = tx.ExecContext(ctx,
			`UPDATE cases SET accepted_at = ?, accepted_by = ?, accepted_ip = ?, accepted_user_agent = ?, updated_at = ?, acceptance_reminded_at = NULL, acceptance_remind_count = 0 WHERE id = ?`,
			now, name, by.IP, by.UserAgent, now, caseID)
		if err != nil {
			return fmt.Errorf("accept case: %w", err)
		}
		return saveSignature(ctx, tx, SignAcceptance, caseID, caseID, by.Signature, now)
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
