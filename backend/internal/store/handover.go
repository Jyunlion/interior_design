package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	maxHandoverNameRunes = 50
	maxHandoverNoteRunes = 200
	maxHandoverQuantity  = 999
)

type HandoverItemInput struct {
	Name     string `json:"name"`
	Quantity int    `json:"quantity"`
	Note     string `json:"note"`
	PhotoID  *int64 `json:"photoId"`
}

type HandoverItem struct {
	ID         int64      `json:"id"`
	CaseID     int64      `json:"caseId"`
	Position   int        `json:"position"`
	Name       string     `json:"name"`
	Quantity   int        `json:"quantity"`
	Note       string     `json:"note"`
	PhotoID    *int64     `json:"photoId"`
	ReceivedAt *time.Time `json:"receivedAt"`
	CreatedAt  time.Time  `json:"createdAt"`
}

type Handover struct {
	Items    []HandoverItem `json:"items"`
	SignedAt *time.Time     `json:"signedAt"`
	SignedBy string         `json:"signedBy"`
	Signed   bool           `json:"signed"`
}

type HandoverShare struct {
	Token    string
	SharedAt *time.Time
	Items    int
	Pending  int
	SignedAt *time.Time
	SelectionsReminder
}

func (input HandoverItemInput) normalized() (HandoverItemInput, error) {
	input.Name = strings.TrimSpace(input.Name)
	input.Note = strings.TrimSpace(input.Note)
	if input.Name == "" {
		return input, fmt.Errorf("%w: handover item name is required", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Name) > maxHandoverNameRunes {
		return input, fmt.Errorf("%w: handover item name is too long", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Note) > maxHandoverNoteRunes {
		return input, fmt.Errorf("%w: handover item note is too long", ErrInvalid)
	}
	if input.Quantity < 1 || input.Quantity > maxHandoverQuantity {
		return input, fmt.Errorf("%w: handover item quantity must be 1 to 999", ErrInvalid)
	}
	return input, nil
}

const handoverItemColumns = `id, case_id, position, name, quantity, note, photo_id, received_at, created_at`

func scanHandoverItem(row rowScanner) (HandoverItem, error) {
	var item HandoverItem
	var photoID sql.NullInt64
	var receivedAt sql.NullString
	var createdAt string
	if err := row.Scan(&item.ID, &item.CaseID, &item.Position, &item.Name, &item.Quantity, &item.Note, &photoID, &receivedAt, &createdAt); err != nil {
		return HandoverItem{}, err
	}
	if photoID.Valid {
		item.PhotoID = &photoID.Int64
	}
	item.ReceivedAt = parseTime(receivedAt)
	item.CreatedAt = mustParseTime(createdAt)
	return item, nil
}

func (s *Store) listHandoverItems(ctx context.Context, scope caseScope) (byCase[HandoverItem], error) {
	where, args := scope.filter("case_id")
	list := []HandoverItem{}
	err := eachRow(ctx, s.db, "handover items", `SELECT `+handoverItemColumns+` FROM handover_items WHERE `+where+` ORDER BY case_id, position, id`, args,
		func(row rowScanner) error {
			item, err := scanHandoverItem(row)
			if err == nil {
				list = append(list, item)
			}
			return err
		})
	return groupByCase(list, func(item HandoverItem) int64 { return item.CaseID }), err
}

func (s *Store) CaseHandover(ctx context.Context, caseID int64) (Handover, error) {
	handover := Handover{}
	var signedAt sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT handover_signed_at, handover_signed_by, `+signedExpr(SignHandover, "cases")+` FROM cases WHERE id = ?`, caseID).
		Scan(&signedAt, &handover.SignedBy, &handover.Signed)
	if err != nil {
		return Handover{}, notFoundIfNoRows(err)
	}
	handover.SignedAt = parseTime(signedAt)
	items, err := s.listHandoverItems(ctx, oneCase(caseID))
	if err != nil {
		return Handover{}, err
	}
	handover.Items = items.of(caseID)
	return handover, nil
}

func (s *Store) HandoverShare(ctx context.Context, caseID int64) (HandoverShare, error) {
	shares, err := s.CaseClientShares(ctx, caseID)
	if err != nil {
		return HandoverShare{}, err
	}
	return shares.Handover, nil
}

func lockOpenHandover(ctx context.Context, tx *Tx, caseID int64) error {
	var signed bool
	if err := tx.QueryRowContext(ctx, `SELECT handover_signed_at IS NOT NULL FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&signed); err != nil {
		return notFoundIfNoRows(err)
	}
	if signed {
		return fmt.Errorf("%w: handover is already signed", ErrWrongState)
	}
	return nil
}

func checkHandoverPhoto(ctx context.Context, tx *Tx, caseID int64, photoID *int64) error {
	if photoID == nil {
		return nil
	}
	var ok bool
	err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM photos WHERE id = ? AND case_id = ? AND expense_id IS NULL)`, *photoID, caseID).Scan(&ok)
	if err != nil {
		return fmt.Errorf("check handover photo: %w", err)
	}
	if !ok {
		return fmt.Errorf("%w: photo does not belong to this case", ErrInvalid)
	}
	return nil
}

func (s *Store) handoverItemCase(ctx context.Context, id int64) (int64, error) {
	var caseID int64
	if err := s.db.QueryRowContext(ctx, `SELECT case_id FROM handover_items WHERE id = ?`, id).Scan(&caseID); err != nil {
		return 0, notFoundIfNoRows(err)
	}
	return caseID, nil
}

func (s *Store) getHandoverItem(ctx context.Context, id int64) (HandoverItem, error) {
	item, err := scanHandoverItem(s.db.QueryRowContext(ctx, `SELECT `+handoverItemColumns+` FROM handover_items WHERE id = ?`, id))
	if err != nil {
		return HandoverItem{}, notFoundIfNoRows(err)
	}
	return item, nil
}

func (s *Store) CreateHandoverItem(ctx context.Context, caseID int64, input HandoverItemInput) (HandoverItem, error) {
	ids, err := s.CreateHandoverItems(ctx, caseID, []HandoverItemInput{input})
	if err != nil {
		return HandoverItem{}, err
	}
	return s.getHandoverItem(ctx, ids[0])
}

func (s *Store) CreateHandoverItems(ctx context.Context, caseID int64, inputs []HandoverItemInput) ([]int64, error) {
	items := make([]HandoverItemInput, len(inputs))
	for i, input := range inputs {
		var err error
		if items[i], err = input.normalized(); err != nil {
			return nil, err
		}
	}
	var ids []int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockOpenHandover(ctx, tx, caseID); err != nil {
			return err
		}
		now := s.timestamp()
		rows := make([][]any, len(items))
		for i, item := range items {
			if err := checkHandoverPhoto(ctx, tx, caseID, item.PhotoID); err != nil {
				return err
			}
			rows[i] = []any{caseID, caseID, i + 1, item.Name, item.Quantity, item.Note, item.PhotoID, now}
		}
		var err error
		ids, err = addRows(ctx, tx, "handover items", `handover_items (case_id, position, name, quantity, note, photo_id, created_at)`,
			`(?, (SELECT COALESCE(MAX(position), 0) FROM handover_items WHERE case_id = ?) + ?, ?, ?, ?, ?, ?)`, rows)
		if err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	return ids, err
}

func (s *Store) UpdateHandoverItem(ctx context.Context, id int64, input HandoverItemInput) (HandoverItem, error) {
	input, err := input.normalized()
	if err != nil {
		return HandoverItem{}, err
	}
	caseID, err := s.handoverItemCase(ctx, id)
	if err != nil {
		return HandoverItem{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := lockOpenHandover(ctx, tx, caseID); err != nil {
			return err
		}
		if err := checkHandoverPhoto(ctx, tx, caseID, input.PhotoID); err != nil {
			return err
		}
		now := s.timestamp()
		_, err := tx.ExecContext(ctx,
			`UPDATE handover_items SET
			   received_at = CASE WHEN name = ? AND quantity = ? THEN received_at ELSE NULL END,
			   name = ?, quantity = ?, note = ?, photo_id = ?
			 WHERE id = ?`,
			input.Name, input.Quantity, input.Name, input.Quantity, input.Note, input.PhotoID, id)
		if err != nil {
			return fmt.Errorf("update handover item: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return HandoverItem{}, err
	}
	return s.getHandoverItem(ctx, id)
}

func (s *Store) DeleteHandoverItem(ctx context.Context, id int64) error {
	caseID, err := s.handoverItemCase(ctx, id)
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if err := lockOpenHandover(ctx, tx, caseID); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM handover_items WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete handover item: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func (s *Store) SetHandoverItemReceived(ctx context.Context, caseID, id int64, received bool, seen []string) error {
	return s.inTx(ctx, func(tx *Tx) error {
		if err := lockOpenHandover(ctx, tx, caseID); err != nil {
			return err
		}
		if received {
			if err := ensureLinkSeen(ctx, tx, ShareHandover, caseID, seen); err != nil {
				return err
			}
		}
		var receivedAt any
		if received {
			receivedAt = s.timestamp()
		}
		result, err := tx.ExecContext(ctx,
			`UPDATE handover_items SET received_at = CASE WHEN ? THEN COALESCE(received_at, ?) ELSE NULL END WHERE id = ? AND case_id = ?`,
			received, receivedAt, id, caseID)
		if err != nil {
			return fmt.Errorf("mark handover item received: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return ErrNotFound
		}
		return nil
	})
}

func (s *Store) SignHandover(ctx context.Context, caseID int64, by Requester) error {
	name, err := signerName(by.Name)
	if err != nil {
		return err
	}
	if by.Signature == "" {
		return fmt.Errorf("%w: signature is required", ErrInvalid)
	}
	if err := validateSignature(by.Signature); err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if err := lockOpenHandover(ctx, tx, caseID); err != nil {
			return err
		}
		var total, pending int
		if err := tx.QueryRowContext(ctx,
			`SELECT COUNT(*), COUNT(*) FILTER (WHERE received_at IS NULL) FROM handover_items WHERE case_id = ?`, caseID).Scan(&total, &pending); err != nil {
			return fmt.Errorf("count handover items: %w", err)
		}
		if total == 0 {
			return fmt.Errorf("%w: handover list is empty", ErrWrongState)
		}
		if err := ensureLinkSeen(ctx, tx, ShareHandover, caseID, by.Seen); err != nil {
			return err
		}
		if pending > 0 {
			return fmt.Errorf("%w: handover items are not all received", ErrWrongState)
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`UPDATE cases SET handover_signed_at = ?, handover_signed_by = ?, handover_signed_ip = ?, handover_signed_user_agent = ?,
			   handover_reminded_at = NULL, handover_remind_count = 0, updated_at = ? WHERE id = ?`,
			now, name, by.IP, by.UserAgent, now, caseID); err != nil {
			return fmt.Errorf("sign handover: %w", err)
		}
		return saveSignature(ctx, tx, SignHandover, caseID, caseID, by.Signature, now)
	})
}

func (s *Store) EnsureHandoverLink(ctx context.Context, caseID int64) (string, error) {
	var token string
	err := s.inTx(ctx, func(tx *Tx) error {
		var items int
		if err := tx.QueryRowContext(ctx, `SELECT (SELECT COUNT(*) FROM handover_items WHERE case_id = cases.id) FROM cases WHERE id = ?`, caseID).Scan(&items); err != nil {
			return notFoundIfNoRows(err)
		}
		if items == 0 {
			return fmt.Errorf("%w: handover list is empty", ErrWrongState)
		}
		var err error
		token, err = ensureShareLink(ctx, tx, caseID, ShareHandover, caseID, s.timestamp())
		return err
	})
	return token, err
}

func (s *Store) RecordHandoverReminder(ctx context.Context, caseID int64) (SelectionsReminder, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockOpenHandover(ctx, tx, caseID); err != nil {
			return fmt.Errorf("%w: handover is not waiting for the client", ErrWrongState)
		}
		var items int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM handover_items WHERE case_id = ?`, caseID).Scan(&items); err != nil {
			return fmt.Errorf("count handover items: %w", err)
		}
		if items == 0 || activeShareToken(ctx, tx, ShareHandover, caseID) == "" {
			return fmt.Errorf("%w: handover is not waiting for the client", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE cases SET handover_reminded_at = ?, handover_remind_count = handover_remind_count + 1 WHERE id = ?`, s.timestamp(), caseID); err != nil {
			return fmt.Errorf("record handover reminder: %w", err)
		}
		return nil
	})
	if err != nil {
		return SelectionsReminder{}, err
	}
	share, err := s.HandoverShare(ctx, caseID)
	return share.SelectionsReminder, err
}

func (s *Store) HandoverPhotoVisible(ctx context.Context, caseID, photoID int64) bool {
	var ok bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM handover_items WHERE case_id = ? AND photo_id = ?)`, caseID, photoID).Scan(&ok)
	return err == nil && ok
}
