package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type ChangeOrderRef struct {
	ID           int64             `json:"id"`
	Number       int64             `json:"number"`
	Status       ChangeOrderStatus `json:"status"`
	RejectReason string            `json:"rejectReason,omitempty"`
}

const changeOrderRef = `CAST(json_build_object('id', other.id, 'number', other.number, 'status', other.status, 'rejectReason', other.reject_reason) AS TEXT)`

const changeOrderRevisionColumns = `(SELECT ` + changeOrderRef + ` FROM change_orders other WHERE other.id = change_orders.revises_id),
	(SELECT ` + changeOrderRef + ` FROM change_orders other WHERE other.revises_id = change_orders.id)`

type changeOrderRefScan struct{ found **ChangeOrderRef }

func (scan changeOrderRefScan) Scan(value any) error {
	var encoded sql.NullString
	if err := encoded.Scan(value); err != nil || !encoded.Valid {
		return err
	}
	return json.Unmarshal([]byte(encoded.String), scan.found)
}

func (s *Store) ReviseChangeOrder(ctx context.Context, id int64) (ChangeOrder, error) {
	if existing, err := revisionOf(ctx, s.db, id); err != nil {
		return ChangeOrder{}, err
	} else if existing != 0 {
		return s.loadChangeOrder(ctx, existing)
	}
	sources, err := photoSources(ctx, s.db, `SELECT p.id, p.file_name, p.content_type FROM photos p JOIN change_orders o ON o.id = p.change_order_id
		WHERE o.id = ? AND o.status = ? ORDER BY p.id`, id, ChangeOrderRejected)
	if err != nil {
		return ChangeOrder{}, err
	}
	copies, err := s.copyPhotoFiles(ctx, sources)
	if err != nil {
		return ChangeOrder{}, err
	}
	var revisionID int64
	created := false
	err = s.inTx(ctx, func(tx *Tx) error {
		selections, err := lockSelectionsOfOrder(ctx, tx, id)
		if err != nil {
			return err
		}
		caseID, status, err := changeOrderState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != ChangeOrderRejected {
			return fmt.Errorf("%w: only a declined change order can be revised", ErrWrongState)
		}
		if revisionID, err = revisionOf(ctx, tx, id); err != nil || revisionID != 0 {
			return err
		}
		created = true
		now := s.timestamp()
		if revisionID, err = insertRevision(ctx, tx, caseID, id, selections, copies, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil || !created {
		s.deleteBlobs(ctx, copiedFileNames(copies))
	}
	if err != nil {
		return ChangeOrder{}, err
	}
	return s.loadChangeOrder(ctx, revisionID)
}

func revisionOf(ctx context.Context, q scopeQueryer, id int64) (int64, error) {
	var revisionID int64
	err := q.QueryRowContext(ctx, `SELECT id FROM change_orders WHERE revises_id = ?`, id).Scan(&revisionID)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return 0, fmt.Errorf("find revision of change order: %w", err)
	}
	return revisionID, nil
}

func insertRevision(ctx context.Context, tx *Tx, caseID, declinedID int64, selections []Selection, copies []photoCopy, now string) (int64, error) {
	declined, err := scanChangeOrder(tx.QueryRowContext(ctx, `SELECT `+changeOrderColumns+` FROM change_orders WHERE id = ?`, declinedID))
	if err != nil {
		return 0, fmt.Errorf("load declined change order: %w", err)
	}
	items, err := loadItems(ctx, tx, ownerChangeOrder, declinedID)
	if err != nil {
		return 0, err
	}
	items = slices.DeleteFunc(items, func(item domain.LineItem) bool {
		return item.SelectionID != 0 && !billableAgain(selections, item.SelectionID, declinedID)
	})
	photoIDs, err := insertCasePhotoCopies(ctx, tx, caseID, copies, now)
	if err != nil {
		return 0, err
	}
	known, err := priceDatesForChangeOrder(ctx, tx, declinedID)
	if err != nil {
		return 0, err
	}
	input := ChangeOrderInput{Title: declined.Title, Reason: declined.Reason, Items: items, PhotoIDs: photoIDs, ExtraDays: declined.ExtraDays, ReplyDays: declined.ReplyDays}
	id, err := insertChangeOrder(ctx, tx, caseID, input, now)
	if err != nil {
		return 0, err
	}
	replaceItems(tx, ownerChangeOrder, id, items, known, now)
	billed := []int64{}
	for _, item := range items {
		if item.SelectionID != 0 {
			billed = append(billed, item.SelectionID)
		}
	}
	tx.later(`UPDATE change_orders SET revises_id = ? WHERE id = ?`, declinedID, id)
	tx.later(`UPDATE material_selections SET change_order_id = ?, price_settled_at = NULL WHERE id = ANY(?)`, id, billed)
	tx.later(`UPDATE crew_issues SET change_order_id = ? WHERE change_order_id = ?`, id, declinedID)
	tx.later(`UPDATE client_requests SET change_order_id = ? WHERE change_order_id = ?`, id, declinedID)
	return id, nil
}

func billableAgain(selections []Selection, selectionID, declinedID int64) bool {
	index := slices.IndexFunc(selections, func(selection Selection) bool { return selection.ID == selectionID })
	if index < 0 {
		return false
	}
	selection := selections[index]
	if selection.ChangeOrderID != nil && *selection.ChangeOrderID != declinedID {
		return false
	}
	progress := selectionProgressByPlace(selections)[selection.place()]
	current := progress.confirmed != nil && progress.confirmed.ID == selectionID && !progress.hasDraft && !progress.undecided()
	return current && !selection.PriceSettled && selection.Quoted == nil && selection.priceOwed() != 0
}

func returnToDeclinedOrder(tx *Tx, id, declinedID int64) {
	tx.later(`UPDATE material_selections s SET change_order_id = ? WHERE s.change_order_id = ? AND s.status = ?
		AND EXISTS (SELECT 1 FROM line_items li WHERE li.owner_kind = ? AND li.owner_id = ? AND li.selection_id = s.id)`,
		declinedID, id, SelectionConfirmed, ownerChangeOrder, declinedID)
	tx.later(`UPDATE crew_issues i SET change_order_id = o.id, status = CASE WHEN i.status = ? THEN ? ELSE i.status END, handled_at = COALESCE(i.handled_at, o.decided_at)
		FROM change_orders o WHERE i.change_order_id = ? AND o.id = ?`, CrewIssueOpen, CrewIssueHandled, id, declinedID)
	tx.later(`UPDATE client_requests SET change_order_id = ? WHERE change_order_id = ?`, declinedID, id)
}
