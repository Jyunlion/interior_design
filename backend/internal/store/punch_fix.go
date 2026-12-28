package store

import (
	"context"
	"fmt"
	"io"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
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

func (item PunchItem) ForClient() PunchItem {
	item.ReportedFixed = item.Status == PunchOpen && item.FixReport != nil
	item.FixedPhotoIDs = item.passedPhotos()
	recheck := item.Recheck
	item.FixReport, item.Recheck = nil, nil
	if len(item.FixedPhotoIDs) > 0 && recheck != nil && len(item.PhotoIDs) > 1 {
		item.withPhotos(slices.DeleteFunc(slices.Clone(item.PhotoIDs), func(id int64) bool { return id == recheck.PhotoID }))
	}
	return item
}

func (item PunchItem) passedPhotos() []int64 {
	if item.Status != PunchFixed || item.FixReport == nil {
		return nil
	}
	return item.FixReport.PhotoIDs
}

func (s *Store) PassedPunchPhoto(ctx context.Context, caseID int64, photo Photo) bool {
	if photo.CaseID != caseID || photo.PunchFixID == nil || photo.ExpenseID != nil {
		return false
	}
	item, err := s.GetPunchItem(ctx, *photo.PunchFixID)
	return err == nil && item.CaseID == caseID && slices.Contains(item.passedPhotos(), photo.ID)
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
		open, err := openPunchTrades(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if !slices.ContainsFunc(open, func(itemTrade string) bool { return domain.TradeKey(itemTrade) == domain.TradeKey(trade) }) {
			return fmt.Errorf("%w: no open punch items for this trade", ErrWrongState)
		}
		now := s.timestamp()
		if trade != "" {
			assignmentID, crewName, err := latestAssignmentForTrade(ctx, tx, caseID, trade)
			if err != nil {
				return err
			}
			if assignmentID != 0 {
				dispatch.Kind = ShareCrew
				dispatch.CrewName = crewName
				dispatch.Token, err = ensureShareLink(ctx, tx, caseID, ShareCrew, assignmentID, now)
				return err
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

func openPunchTrades(ctx context.Context, q queryer, caseID int64) ([]string, error) {
	trades := []string{}
	err := eachRow(ctx, q, "open punch trades", `SELECT trade FROM punch_items WHERE case_id = ? AND status = ?`, []any{caseID, PunchOpen},
		func(row rowScanner) error {
			var trade string
			if err := row.Scan(&trade); err != nil {
				return err
			}
			trades = append(trades, trade)
			return nil
		})
	return trades, err
}

func latestAssignmentForTrade(ctx context.Context, q queryer, caseID int64, trade string) (int64, string, error) {
	var foundID int64
	var foundCrew string
	err := eachRow(ctx, q, "crew assignments for trade",
		`SELECT id, crew_name, trade FROM `+siteVisits+` WHERE case_id = ? ORDER BY starts_on DESC, id DESC`, []any{caseID},
		func(row rowScanner) error {
			var id int64
			var crewName, assignedTrade string
			if err := row.Scan(&id, &crewName, &assignedTrade); err != nil {
				return err
			}
			if foundID == 0 && domain.SameTrade(assignedTrade, trade) {
				foundID, foundCrew = id, crewName
			}
			return nil
		})
	return foundID, foundCrew, err
}

func crewContactForTrade(ctx context.Context, q queryer, trade string) (string, error) {
	if trade == "" {
		return "", nil
	}
	found := ""
	err := eachRow(ctx, q, "crew contacts for trade",
		`SELECT k.name, k.trades FROM crew_contacts k
		 ORDER BY (SELECT MAX(a.ends_on) FROM crew_assignments a WHERE `+crewContactMatch+`) DESC NULLS LAST, k.name`, nil,
		func(row rowScanner) error {
			var name, trades string
			if err := row.Scan(&name, &trades); err != nil {
				return err
			}
			if found == "" && slices.ContainsFunc(splitLines(trades), func(contactTrade string) bool { return domain.SameTrade(contactTrade, trade) }) {
				found = name
			}
			return nil
		})
	return found, err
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
	trade := domain.TradeKey(scope.Trade)
	open := []PunchItem{}
	for _, item := range items {
		if item.Status == PunchOpen && domain.TradeKey(item.Trade) == trade {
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
	if item.CaseID != scope.CaseID || domain.TradeKey(item.Trade) != domain.TradeKey(scope.Trade) {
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
	input.Note = strings.TrimSpace(input.Note)
	var err error
	if input.Name, err = signerName(input.Name); err != nil {
		return input, err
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
	var leftOut []int64
	err = s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		var status PunchStatus
		if err := tx.QueryRowContext(ctx, `SELECT case_id, status FROM punch_items WHERE id = ? FOR UPDATE`, id).Scan(&caseID, &status); err != nil {
			return notFoundIfNoRows(err)
		}
		if status != PunchOpen {
			return fmt.Errorf("%w: punch item is already fixed", ErrWrongState)
		}
		dropped, err := keepPunchFixPhotos(ctx, tx, id, input.PhotoIDs)
		if err != nil {
			return err
		}
		leftOut = dropped
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`UPDATE punch_items SET fix_reported_at = ?, fix_reported_by = ?, fix_note = ? WHERE id = ?`,
			now, input.Name, input.Note, id); err != nil {
			return fmt.Errorf("report punch fix: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return PunchItem{}, err
	}
	s.deleteUploadsLeftOut(ctx, leftOut)
	return s.GetPunchItem(ctx, id)
}

func keepPunchFixPhotos(ctx context.Context, tx *Tx, id int64, photoIDs []int64) ([]int64, error) {
	rows, err := tx.QueryContext(ctx, `SELECT id FROM photos WHERE punch_fix_item_id = ?`, id)
	if err != nil {
		return nil, fmt.Errorf("list punch fix photos: %w", err)
	}
	uploaded, err := collectIDs(rows)
	if err != nil {
		return nil, err
	}
	for _, photoID := range photoIDs {
		if !slices.Contains(uploaded, photoID) {
			return nil, fmt.Errorf("%w: photo %d does not belong to this item", ErrInvalid, photoID)
		}
	}
	leftOut := []int64{}
	for _, photoID := range uploaded {
		if slices.Contains(photoIDs, photoID) {
			continue
		}
		if _, err := tx.ExecContext(ctx, `UPDATE photos SET punch_fix_item_id = NULL WHERE id = ?`, photoID); err != nil {
			return nil, fmt.Errorf("detach punch fix photo: %w", err)
		}
		leftOut = append(leftOut, photoID)
	}
	return leftOut, nil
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
