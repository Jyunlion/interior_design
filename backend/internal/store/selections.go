package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
)

type SelectionStatus string

const (
	SelectionDraft     SelectionStatus = "draft"
	SelectionConfirmed SelectionStatus = "confirmed"
	SelectionDeclined  SelectionStatus = "declined"
)

type SelectionInput struct {
	Location string  `json:"location"`
	Item     string  `json:"item"`
	Spec     string  `json:"spec"`
	Note     string  `json:"note"`
	Trade    string  `json:"trade"`
	PhotoIDs []int64 `json:"photoIds"`
}

type SelectionTradeInput struct {
	Trade string `json:"trade"`
}

type Selection struct {
	ID          int64           `json:"id"`
	CaseID      int64           `json:"caseId"`
	Location    string          `json:"location"`
	Item        string          `json:"item"`
	Spec        string          `json:"spec"`
	Note        string          `json:"note"`
	Trade       string          `json:"trade"`
	Status      SelectionStatus `json:"status"`
	ConfirmedAt *time.Time      `json:"confirmedAt"`
	ConfirmedBy string          `json:"confirmedBy"`
	CreatedAt   time.Time       `json:"createdAt"`
	PhotoIDs    []int64         `json:"photoIds"`
}

func (input SelectionInput) normalized() (SelectionInput, error) {
	input.Location = strings.TrimSpace(input.Location)
	input.Item = strings.TrimSpace(input.Item)
	input.Spec = strings.TrimSpace(input.Spec)
	input.Note = strings.TrimSpace(input.Note)
	input.Trade = strings.TrimSpace(input.Trade)
	if input.Item == "" || input.Spec == "" {
		return input, fmt.Errorf("%w: selection item and spec are required", ErrInvalid)
	}
	return input, nil
}

func (s *Store) ListSelections(ctx context.Context, caseID int64) ([]Selection, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	selections, err := s.listSelections(ctx, oneCase(caseID))
	return selections.of(caseID), err
}

func (s *Store) listSelections(ctx context.Context, scope caseScope) (byCase[Selection], error) {
	where, args := scope.filter("case_id")
	photos, err := photoIDsByOwner(ctx, s.db, photoOwnerSelection, scope)
	if err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+selectionColumns+` FROM material_selections WHERE `+where+` ORDER BY CASE WHEN status = ? THEN 0 ELSE 1 END, id`, append(args, SelectionDraft)...)
	if err != nil {
		return nil, fmt.Errorf("list selections: %w", err)
	}
	defer func() { _ = rows.Close() }()
	selections := byCase[Selection]{}
	for rows.Next() {
		selection, err := scanSelection(rows)
		if err != nil {
			return nil, fmt.Errorf("scan selection: %w", err)
		}
		selection.PhotoIDs = nonNilIDs(photos[selection.ID])
		selections.add(selection.CaseID, selection)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate selections: %w", err)
	}
	return selections, nil
}

const selectionColumns = `id, case_id, location, item, spec, note, status, confirmed_at, confirmed_by, created_at, trade`

func scanSelection(row interface{ Scan(...any) error }) (Selection, error) {
	var selection Selection
	var createdAt string
	var confirmedAt sql.NullString
	err := row.Scan(&selection.ID, &selection.CaseID, &selection.Location, &selection.Item, &selection.Spec, &selection.Note,
		&selection.Status, &confirmedAt, &selection.ConfirmedBy, &createdAt, &selection.Trade)
	if err != nil {
		return Selection{}, err
	}
	selection.CreatedAt = mustParseTime(createdAt)
	selection.ConfirmedAt = parseTime(confirmedAt)
	return selection, nil
}

func (s *Store) GetSelection(ctx context.Context, id int64) (Selection, error) {
	selection, err := scanSelection(s.db.QueryRowContext(ctx, `SELECT `+selectionColumns+` FROM material_selections WHERE id = ?`, id))
	if err != nil {
		return Selection{}, notFoundIfNoRows(err)
	}
	selection.PhotoIDs, err = photoIDsFor(ctx, s.db, photoOwnerSelection, id)
	if err != nil {
		return Selection{}, err
	}
	return selection, nil
}

func (s *Store) CreateSelection(ctx context.Context, caseID int64, input SelectionInput) (Selection, error) {
	input, err := input.normalized()
	if err != nil {
		return Selection{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		now := s.timestamp()
		var err error
		if id, err = insertSelection(ctx, tx, caseID, input, sql.NullInt64{}, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return Selection{}, err
	}
	return s.GetSelection(ctx, id)
}

func insertSelection(ctx context.Context, tx *Tx, caseID int64, input SelectionInput, proposalItemID sql.NullInt64, now string) (int64, error) {
	var id int64
	err := tx.QueryRowContext(ctx,
		`INSERT INTO material_selections (case_id, location, item, spec, note, trade, status, created_at, proposal_item_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		caseID, input.Location, input.Item, input.Spec, input.Note, input.Trade, SelectionDraft, now, proposalItemID).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("insert selection: %w", err)
	}
	return id, attachPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerSelection, id)
}

func (s *Store) UpdateSelection(ctx context.Context, id int64, input SelectionInput) (Selection, error) {
	input, err := input.normalized()
	if err != nil {
		return Selection{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, err := draftSelectionCase(ctx, tx, id)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE material_selections SET location = ?, item = ?, spec = ?, note = ?, trade = ? WHERE id = ?`,
			input.Location, input.Item, input.Spec, input.Note, input.Trade, id); err != nil {
			return fmt.Errorf("update selection: %w", err)
		}
		if err := detachSelectionPhotos(ctx, tx, id); err != nil {
			return err
		}
		if err := attachPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerSelection, id); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return Selection{}, err
	}
	return s.GetSelection(ctx, id)
}

func (s *Store) SetSelectionTrade(ctx context.Context, id int64, input SelectionTradeInput) (Selection, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		err := tx.QueryRowContext(ctx, `UPDATE material_selections SET trade = ? WHERE id = ? RETURNING case_id`, strings.TrimSpace(input.Trade), id).Scan(&caseID)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return Selection{}, err
	}
	return s.GetSelection(ctx, id)
}

func (s *Store) DeleteSelection(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		caseID, err := draftSelectionCase(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := detachSelectionPhotos(ctx, tx, id); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM material_selections WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete selection: %w", err)
		}
		if err := clearSelectionsReminderWithoutDrafts(ctx, tx, caseID); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func (s *Store) ConfirmSelections(ctx context.Context, caseID int64, by Requester, choices []int64) error {
	name := strings.TrimSpace(by.Name)
	if name == "" {
		return fmt.Errorf("%w: name is required", ErrInvalid)
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		drafts, err := draftSelectionOptions(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if len(drafts) == 0 {
			return fmt.Errorf("%w: no selections are waiting for confirmation", ErrWrongState)
		}
		chosen, declined, err := pickSelectionOptions(drafts, choices)
		if err != nil {
			return err
		}
		now := s.timestamp()
		for _, id := range chosen {
			if _, err := tx.ExecContext(ctx,
				`UPDATE material_selections SET status = ?, confirmed_at = ?, confirmed_by = ?, confirmed_ip = ?, confirmed_user_agent = ? WHERE id = ?`,
				SelectionConfirmed, now, name, by.IP, by.UserAgent, id); err != nil {
				return fmt.Errorf("confirm selection: %w", err)
			}
		}
		for _, id := range declined {
			if _, err := tx.ExecContext(ctx, `UPDATE material_selections SET status = ? WHERE id = ?`, SelectionDeclined, id); err != nil {
				return fmt.Errorf("decline selection: %w", err)
			}
		}
		if err := clearSelectionsReminder(ctx, tx, caseID); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
}

type selectionOption struct {
	id    int64
	group string
}

func draftSelectionOptions(ctx context.Context, tx *Tx, caseID int64) ([]selectionOption, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT id, location, item FROM material_selections WHERE case_id = ? AND status = ? ORDER BY id FOR UPDATE`, caseID, SelectionDraft)
	if err != nil {
		return nil, fmt.Errorf("list draft selections: %w", err)
	}
	defer func() { _ = rows.Close() }()
	options := []selectionOption{}
	for rows.Next() {
		var option selectionOption
		var location, item string
		if err := rows.Scan(&option.id, &location, &item); err != nil {
			return nil, fmt.Errorf("scan draft selection: %w", err)
		}
		option.group = location + "\x00" + item
		options = append(options, option)
	}
	return options, rows.Err()
}

func pickSelectionOptions(drafts []selectionOption, choices []int64) (chosen, declined []int64, err error) {
	picked := map[int64]bool{}
	for _, id := range choices {
		picked[id] = true
	}
	groups := map[string][]int64{}
	order := []string{}
	for _, draft := range drafts {
		if _, seen := groups[draft.group]; !seen {
			order = append(order, draft.group)
		}
		groups[draft.group] = append(groups[draft.group], draft.id)
	}
	used := 0
	for _, group := range order {
		ids := groups[group]
		if len(ids) == 1 {
			chosen = append(chosen, ids[0])
			if picked[ids[0]] {
				used++
			}
			continue
		}
		var pick int64
		for _, id := range ids {
			if picked[id] {
				if pick != 0 {
					return nil, nil, fmt.Errorf("%w: choose exactly one option for each item", ErrInvalid)
				}
				pick = id
			}
		}
		if pick == 0 {
			return nil, nil, fmt.Errorf("%w: choose exactly one option for each item", ErrInvalid)
		}
		used++
		for _, id := range ids {
			if id == pick {
				chosen = append(chosen, id)
			} else {
				declined = append(declined, id)
			}
		}
	}
	if used != len(picked) {
		return nil, nil, fmt.Errorf("%w: choose exactly one option for each item", ErrInvalid)
	}
	return chosen, declined, nil
}

func draftSelectionCase(ctx context.Context, tx *Tx, id int64) (int64, error) {
	var caseID int64
	var status SelectionStatus
	err := tx.QueryRowContext(ctx, `SELECT case_id, status FROM material_selections WHERE id = ? FOR UPDATE`, id).Scan(&caseID, &status)
	if err != nil {
		return 0, notFoundIfNoRows(err)
	}
	if status != SelectionDraft {
		return 0, fmt.Errorf("%w: a confirmed selection cannot be changed", ErrWrongState)
	}
	return caseID, nil
}

func detachSelectionPhotos(ctx context.Context, tx *Tx, id int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE photos SET selection_id = NULL WHERE selection_id = ?`, id); err != nil {
		return fmt.Errorf("detach selection photos: %w", err)
	}
	return nil
}
