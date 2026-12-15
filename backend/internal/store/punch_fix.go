package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	MaxPunchFixPhotos   = 3
	maxPunchFixUploads  = 10
	maxPunchFixNoteRune = 500
)

type PunchFixReport struct {
	By       string    `json:"by"`
	Note     string    `json:"note"`
	At       time.Time `json:"at"`
	PhotoIDs []int64   `json:"photoIds"`
}

type PunchFixInput struct {
	Name     string  `json:"name"`
	Note     string  `json:"note"`
	PhotoIDs []int64 `json:"photoIds"`
}

type PunchDispatchInput struct {
	Trade string `json:"trade"`
}

type PunchDispatch struct {
	ID       int64     `json:"-"`
	CaseID   int64     `json:"-"`
	Kind     ShareKind `json:"kind"`
	Token    string    `json:"token"`
	Trade    string    `json:"trade"`
	CrewName string    `json:"crewName"`
}

type PunchScope struct {
	CaseID int64
	Trade  string
}

func (item *PunchItem) withFixPhotos(photoIDs []int64) {
	if item.FixReport != nil {
		item.FixReport.PhotoIDs = nonNilIDs(photoIDs)
	}
}

func (item PunchItem) WithoutFixReport() PunchItem {
	item.FixReport = nil
	return item
}

func normalizedTrade(trade string) string {
	return strings.TrimSpace(trade)
}

func (s *Store) DispatchPunchTrade(ctx context.Context, caseID int64, input PunchDispatchInput) (PunchDispatch, error) {
	trade := normalizedTrade(input.Trade)
	if utf8.RuneCountInString(trade) > maxCrewTradeRunes {
		return PunchDispatch{}, fmt.Errorf("%w: trade is too long", ErrInvalid)
	}
	dispatch := PunchDispatch{CaseID: caseID, Trade: trade}
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		var open int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*) FROM punch_items WHERE case_id = ? AND status = ? AND btrim(trade) = ?`, caseID, PunchOpen, trade).Scan(&open); err != nil {
			return fmt.Errorf("count open punch items: %w", err)
		}
		if open == 0 {
			return fmt.Errorf("%w: no open punch items for this trade", ErrWrongState)
		}
		now := s.timestamp()
		if trade != "" {
			var assignmentID int64
			err := tx.QueryRowContext(ctx,
				`SELECT id, crew_name FROM crew_assignments WHERE case_id = ? AND btrim(trade) = ? ORDER BY starts_on DESC, id DESC LIMIT 1`,
				caseID, trade).Scan(&assignmentID, &dispatch.CrewName)
			if err == nil {
				dispatch.Kind = ShareCrew
				dispatch.Token, err = ensureShareLink(ctx, tx, caseID, ShareCrew, assignmentID, now)
				return err
			}
			if !errors.Is(err, sql.ErrNoRows) {
				return fmt.Errorf("find crew assignment for trade: %w", err)
			}
		}
		crewName, err := crewContactForTrade(ctx, tx, trade)
		if err != nil {
			return err
		}
		dispatch.Kind = SharePunch
		dispatch.CrewName = crewName
		err = tx.QueryRowContext(ctx,
			`INSERT INTO punch_dispatches (case_id, trade, crew_name, created_at) VALUES (?, ?, ?, ?)
			 ON CONFLICT (case_id, trade) DO UPDATE SET crew_name = EXCLUDED.crew_name RETURNING id`,
			caseID, trade, crewName, now).Scan(&dispatch.ID)
		if err != nil {
			return fmt.Errorf("save punch dispatch: %w", err)
		}
		dispatch.Token, err = ensureShareLink(ctx, tx, caseID, SharePunch, dispatch.ID, now)
		return err
	})
	if err != nil {
		return PunchDispatch{}, err
	}
	return dispatch, nil
}

func crewContactForTrade(ctx context.Context, tx *Tx, trade string) (string, error) {
	if trade == "" {
		return "", nil
	}
	var name string
	err := tx.QueryRowContext(ctx,
		`SELECT k.name FROM crew_contacts k
		 WHERE ? = ANY(string_to_array(k.trades, E'\n'))
		 ORDER BY (SELECT MAX(a.ends_on) FROM crew_assignments a WHERE `+crewContactMatch+`) DESC NULLS LAST, k.name
		 LIMIT 1`, trade).Scan(&name)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("find crew contact for trade: %w", err)
	}
	return name, nil
}

func (s *Store) GetPunchDispatch(ctx context.Context, id int64) (PunchDispatch, error) {
	dispatch := PunchDispatch{ID: id, Kind: SharePunch}
	err := s.db.QueryRowContext(ctx, `SELECT case_id, trade, crew_name FROM punch_dispatches WHERE id = ?`, id).
		Scan(&dispatch.CaseID, &dispatch.Trade, &dispatch.CrewName)
	if err != nil {
		return PunchDispatch{}, notFoundIfNoRows(err)
	}
	return dispatch, nil
}

func (s *Store) ListOpenPunchItemsForTrade(ctx context.Context, scope PunchScope) ([]PunchItem, error) {
	items, err := s.ListPunchItems(ctx, scope.CaseID)
	if err != nil {
		return nil, err
	}
	trade := normalizedTrade(scope.Trade)
	open := []PunchItem{}
	for _, item := range items {
		if item.Status == PunchOpen && normalizedTrade(item.Trade) == trade {
			open = append(open, item)
		}
	}
	return open, nil
}

func (s *Store) PunchItemInScope(ctx context.Context, scope PunchScope, id int64) (PunchItem, error) {
	item, err := s.GetPunchItem(ctx, id)
	if err != nil {
		return PunchItem{}, err
	}
	if item.CaseID != scope.CaseID || normalizedTrade(item.Trade) != normalizedTrade(scope.Trade) {
		return PunchItem{}, ErrNotFound
	}
	return item, nil
}

func (s *Store) SavePunchFixPhoto(ctx context.Context, scope PunchScope, id int64, contentType string, data io.Reader) (Photo, error) {
	item, err := s.PunchItemInScope(ctx, scope, id)
	if err != nil {
		return Photo{}, err
	}
	if item.Status != PunchOpen {
		return Photo{}, fmt.Errorf("%w: punch item is already fixed", ErrWrongState)
	}
	var count int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM photos WHERE punch_fix_item_id = ?`, id).Scan(&count); err != nil {
		return Photo{}, fmt.Errorf("count punch fix photos: %w", err)
	}
	if count >= maxPunchFixUploads {
		return Photo{}, fmt.Errorf("%w: too many punch fix photos", ErrWrongState)
	}
	photo, err := s.savePhoto(ctx, item.CaseID, contentType, data, photoOrigin{link: true})
	if err != nil {
		return Photo{}, err
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE photos SET punch_fix_item_id = ? WHERE id = ?`, id, photo.ID); err != nil {
		return Photo{}, fmt.Errorf("attach punch fix photo: %w", err)
	}
	photo.PunchFixID = &id
	return photo, nil
}

func (input PunchFixInput) normalized() (PunchFixInput, error) {
	input.Name = strings.TrimSpace(input.Name)
	input.Note = strings.TrimSpace(input.Note)
	if input.Name == "" {
		return input, fmt.Errorf("%w: name is required", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Note) > maxPunchFixNoteRune {
		return input, fmt.Errorf("%w: note is too long", ErrInvalid)
	}
	if len(input.PhotoIDs) > MaxPunchFixPhotos {
		return input, fmt.Errorf("%w: at most %d photos", ErrInvalid, MaxPunchFixPhotos)
	}
	return input, nil
}

func (s *Store) ReportPunchFix(ctx context.Context, scope PunchScope, id int64, input PunchFixInput) (PunchItem, error) {
	input, err := input.normalized()
	if err != nil {
		return PunchItem{}, err
	}
	if _, err := s.PunchItemInScope(ctx, scope, id); err != nil {
		return PunchItem{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		var status PunchStatus
		if err := tx.QueryRowContext(ctx, `SELECT case_id, status FROM punch_items WHERE id = ? FOR UPDATE`, id).Scan(&caseID, &status); err != nil {
			return notFoundIfNoRows(err)
		}
		if status != PunchOpen {
			return fmt.Errorf("%w: punch item is already fixed", ErrWrongState)
		}
		if err := keepPunchFixPhotos(ctx, tx, id, input.PhotoIDs); err != nil {
			return err
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`UPDATE punch_items SET fix_reported_at = ?, fix_reported_by = ?, fix_note = ? WHERE id = ?`,
			now, truncateRunes(input.Name, maxCrewNameRunes), input.Note, id); err != nil {
			return fmt.Errorf("report punch fix: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return PunchItem{}, err
	}
	return s.GetPunchItem(ctx, id)
}

func keepPunchFixPhotos(ctx context.Context, tx *Tx, id int64, photoIDs []int64) error {
	rows, err := tx.QueryContext(ctx, `SELECT id FROM photos WHERE punch_fix_item_id = ?`, id)
	if err != nil {
		return fmt.Errorf("list punch fix photos: %w", err)
	}
	uploaded, err := collectIDs(rows)
	if err != nil {
		return err
	}
	for _, photoID := range photoIDs {
		if !slices.Contains(uploaded, photoID) {
			return fmt.Errorf("%w: photo %d does not belong to this item", ErrInvalid, photoID)
		}
	}
	for _, photoID := range uploaded {
		if slices.Contains(photoIDs, photoID) {
			continue
		}
		if _, err := tx.ExecContext(ctx, `UPDATE photos SET punch_fix_item_id = NULL WHERE id = ?`, photoID); err != nil {
			return fmt.Errorf("detach punch fix photo: %w", err)
		}
	}
	return nil
}

func clearPunchFixReport(ctx context.Context, tx *Tx, id int64) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE punch_items SET fix_reported_at = NULL, fix_reported_by = '', fix_note = '' WHERE id = ?`, id); err != nil {
		return fmt.Errorf("clear punch fix report: %w", err)
	}
	return detachPunchFixPhotos(ctx, tx, id)
}

func detachPunchFixPhotos(ctx context.Context, tx *Tx, id int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE photos SET punch_fix_item_id = NULL WHERE punch_fix_item_id = ?`, id); err != nil {
		return fmt.Errorf("detach punch fix photos: %w", err)
	}
	return nil
}
