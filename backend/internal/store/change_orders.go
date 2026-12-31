package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type ChangeOrderStatus string

const (
	ChangeOrderDraft    ChangeOrderStatus = "draft"
	ChangeOrderSent     ChangeOrderStatus = "sent"
	ChangeOrderApproved ChangeOrderStatus = "approved"
	ChangeOrderRejected ChangeOrderStatus = "rejected"
)

type ChangeOrderInput struct {
	Title     string            `json:"title"`
	Reason    string            `json:"reason"`
	Items     []domain.LineItem `json:"items"`
	PhotoIDs  []int64           `json:"photoIds"`
	ExtraDays int               `json:"extraDays"`
	ReplyDays int               `json:"replyDays"`
}

type ChangeOrder struct {
	ID           int64             `json:"id"`
	CaseID       int64             `json:"caseId"`
	Number       int64             `json:"number"`
	Title        string            `json:"title"`
	Reason       string            `json:"reason"`
	Status       ChangeOrderStatus `json:"status"`
	Subtotal     int64             `json:"subtotal"`
	TaxRate      int               `json:"taxRate"`
	Tax          int64             `json:"tax"`
	Total        int64             `json:"total"`
	Items        []LineItemView    `json:"items"`
	PhotoIDs     []int64           `json:"photoIds"`
	SentAt       *time.Time        `json:"sentAt"`
	DecidedAt    *time.Time        `json:"decidedAt"`
	DecidedBy    string            `json:"decidedBy"`
	RejectReason string            `json:"rejectReason"`
	ShareToken   string            `json:"shareToken"`
	CreatedAt    time.Time         `json:"createdAt"`
	Signed       bool              `json:"signed"`
	ExtraDays    int               `json:"extraDays"`
	ReplyDays    int               `json:"replyDays"`
	ReplyBy      string            `json:"replyBy"`

	Billing *ChangeOrderBilling `json:"billing,omitempty"`
	Parked  bool                `json:"parked,omitempty"`

	Revises   *ChangeOrderRef `json:"revises,omitempty"`
	RevisedBy *ChangeOrderRef `json:"revisedBy,omitempty"`

	CrewStopped bool `json:"-"`

	LastRemindedAt *time.Time `json:"lastRemindedAt,omitempty"`
	RemindCount    int        `json:"remindCount,omitempty"`
}

func (input ChangeOrderInput) normalized() (ChangeOrderInput, error) {
	input.Title = strings.TrimSpace(input.Title)
	input.Reason = strings.TrimSpace(input.Reason)
	if input.Title == "" {
		return input, fmt.Errorf("%w: title is required", ErrInvalid)
	}
	if input.ReplyDays < 0 || input.ReplyDays > maxChangeOrderReplyDays {
		return input, fmt.Errorf("%w: reply days must be between 0 and %d", ErrInvalid, maxChangeOrderReplyDays)
	}
	if input.ExtraDays < 0 || input.ExtraDays > maxChangeOrderExtraDays {
		return input, fmt.Errorf("%w: extra days must be between 0 and %d", ErrInvalid, maxChangeOrderExtraDays)
	}
	items, err := normalizeItems(input.Items, true)
	if err != nil {
		return input, err
	}
	input.Items = items
	return input, nil
}

var changeOrderColumns = `id, case_id, number, title, reason, status, total, decided_at, decided_by, reject_reason, created_at, sent_at, ` + signedExpr(SignChangeOrder, "change_orders") + `, extra_days, reply_days, reply_by, last_reminded_at, remind_count, tax_rate, tax, parked_at IS NOT NULL, ` + strings.ReplaceAll(crewStoppedForOrder, "o.id", "change_orders.id") + `, ` + changeOrderRevisionColumns

func scanChangeOrder(row interface{ Scan(...any) error }) (ChangeOrder, error) {
	var order ChangeOrder
	var decidedAt, sentAt, remindedAt sql.NullString
	var createdAt string
	err := row.Scan(&order.ID, &order.CaseID, &order.Number, &order.Title, &order.Reason, &order.Status, &order.Total,
		&decidedAt, &order.DecidedBy, &order.RejectReason, &createdAt, &sentAt, &order.Signed, &order.ExtraDays, &order.ReplyDays, &order.ReplyBy, &remindedAt, &order.RemindCount, &order.TaxRate, &order.Tax, &order.Parked, &order.CrewStopped, changeOrderRefScan{&order.Revises}, changeOrderRefScan{&order.RevisedBy})
	if err != nil {
		return ChangeOrder{}, err
	}
	order.DecidedAt = parseTime(decidedAt)
	order.SentAt = parseTime(sentAt)
	order.LastRemindedAt = parseTime(remindedAt)
	order.CreatedAt = mustParseTime(createdAt)
	order.Subtotal = order.Total - order.Tax
	return order, nil
}

func (s *Store) loadChangeOrder(ctx context.Context, id int64) (ChangeOrder, error) {
	order, err := scanChangeOrder(s.db.QueryRowContext(ctx, `SELECT `+changeOrderColumns+` FROM change_orders WHERE id = ?`, id))
	if err != nil {
		return ChangeOrder{}, notFoundIfNoRows(err)
	}
	items, err := loadItems(ctx, s.db, ownerChangeOrder, id)
	if err != nil {
		return ChangeOrder{}, err
	}
	order.Items = viewItems(items)
	order.PhotoIDs, err = photoIDsFor(ctx, s.db, photoOwnerChangeOrder, id)
	if err != nil {
		return ChangeOrder{}, err
	}
	if order.Status != ChangeOrderDraft {
		order.ShareToken = activeShareToken(ctx, s.db, ShareChangeOrder, id)
	}
	order.Billing, err = s.changeOrderBilling(ctx, order)
	return order, err
}

func (s *Store) GetChangeOrder(ctx context.Context, id int64) (ChangeOrder, error) {
	return s.loadChangeOrder(ctx, id)
}

func (s *Store) ListChangeOrders(ctx context.Context, caseID int64) ([]ChangeOrder, error) {
	return listOfCase(ctx, s, caseID, s.listChangeOrders)
}

func (s *Store) listChangeOrders(ctx context.Context, scope caseScope) (byCase[ChangeOrder], error) {
	var items map[int64][]domain.LineItem
	var photos map[int64][]int64
	var tokens map[int64]string
	orders := []ChangeOrder{}
	where, args := scope.filter("case_id")
	err := s.togetherUnlessBesideOthers(ctx,
		readInto(&items, func(ctx context.Context) (map[int64][]domain.LineItem, error) {
			return loadItemsForCase(ctx, s.db, ownerChangeOrder, "change_orders", scope)
		}),
		readInto(&photos, func(ctx context.Context) (map[int64][]int64, error) {
			return photoIDsByOwner(ctx, s.db, photoOwnerChangeOrder, scope)
		}),
		readInto(&tokens, func(ctx context.Context) (map[int64]string, error) {
			return activeShareTokensForCase(ctx, s.db, ShareChangeOrder, scope)
		}),
		func(ctx context.Context) error {
			return eachRow(ctx, s.db, "change orders", `SELECT `+changeOrderColumns+` FROM change_orders WHERE `+where+` ORDER BY number DESC`, args, func(row rowScanner) error {
				order, err := scanChangeOrder(row)
				orders = append(orders, order)
				return err
			})
		})
	if err != nil {
		return nil, err
	}
	for i := range orders {
		orders[i].Items = viewItems(items[orders[i].ID])
		orders[i].PhotoIDs = nonNilIDs(photos[orders[i].ID])
		if orders[i].Status != ChangeOrderDraft {
			orders[i].ShareToken = tokens[orders[i].ID]
		}
	}
	return groupByCase(orders, func(order ChangeOrder) int64 { return order.CaseID }), nil
}

func (s *Store) CreateChangeOrder(ctx context.Context, caseID int64, input ChangeOrderInput) (ChangeOrder, error) {
	input, err := input.normalized()
	if err != nil {
		return ChangeOrder{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		selections, err := lockSelections(ctx, tx, caseID)
		if err != nil {
			return err
		}
		now := s.timestamp()
		if id, err = insertChangeOrder(ctx, tx, caseID, input, now); err != nil {
			return err
		}
		if err := billSelectionLines(ctx, tx, id, selections, input.Items); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return ChangeOrder{}, err
	}
	return answer(s, ChangeOrder{ID: id}, func() (ChangeOrder, error) { return s.loadChangeOrder(ctx, id) })
}

func nextChangeOrderNumber(ctx context.Context, q scopeQueryer, caseID int64) (int64, error) {
	var number int64
	err := q.QueryRowContext(ctx,
		`SELECT GREATEST(last_shown_change_order_number, (SELECT COALESCE(MAX(number), 0) FROM change_orders WHERE case_id = cases.id)) + 1
		 FROM cases WHERE id = ?`, caseID).Scan(&number)
	if err != nil {
		return 0, fmt.Errorf("next change order number: %w", err)
	}
	return number, nil
}

func insertChangeOrder(ctx context.Context, tx *Tx, caseID int64, input ChangeOrderInput, now string) (int64, error) {
	number, err := nextChangeOrderNumber(ctx, tx, caseID)
	if err != nil {
		return 0, err
	}
	taxRate, err := changeOrderTaxRate(ctx, tx, caseID)
	if err != nil {
		return 0, err
	}
	subtotal := domain.Total(input.Items)
	tax := domain.Tax(subtotal, taxRate)
	var id int64
	err = tx.QueryRowContext(ctx,
		`INSERT INTO change_orders (case_id, number, title, reason, status, total, created_at, extra_days, reply_days, tax_rate, tax) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		caseID, number, input.Title, input.Reason, ChangeOrderDraft, subtotal+tax, now, input.ExtraDays, input.ReplyDays, taxRate, tax).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("insert change order: %w", err)
	}
	return id, writeChangeOrderDetails(ctx, tx, caseID, id, input, now)
}

func (s *Store) UpdateChangeOrder(ctx context.Context, id int64, input ChangeOrderInput) (ChangeOrder, error) {
	input, err := input.normalized()
	if err != nil {
		return ChangeOrder{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		selections, err := lockSelectionsOfOrder(ctx, tx, id)
		if err != nil {
			return err
		}
		caseID, status, err := changeOrderState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != ChangeOrderDraft {
			return fmt.Errorf("%w: only a draft change order can be edited", ErrWrongState)
		}
		if err := billSelectionLines(ctx, tx, id, selections, input.Items); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `UPDATE change_orders SET title = ?, reason = ?, extra_days = ?, reply_days = ? WHERE id = ?`,
			input.Title, input.Reason, input.ExtraDays, input.ReplyDays, id)
		if err != nil {
			return fmt.Errorf("update change order: %w", err)
		}
		if err := applyChangeOrderAmounts(ctx, tx, caseID, id, input.Items); err != nil {
			return err
		}
		if err := writeChangeOrderDetails(ctx, tx, caseID, id, input, s.timestamp()); err != nil {
			return err
		}
		unparkChangeOrder(tx, id, s.timestamp())
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return ChangeOrder{}, err
	}
	return s.loadChangeOrder(ctx, id)
}

func (s *Store) DeleteChangeOrder(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		selections, err := lockSelectionsOfOrder(ctx, tx, id)
		if err != nil {
			return err
		}
		caseID, status, err := changeOrderState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != ChangeOrderDraft {
			return fmt.Errorf("%w: only a draft change order can be deleted", ErrWrongState)
		}
		if err := deleteDraftChangeOrder(ctx, tx, caseID, id, selections); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func deleteDraftChangeOrder(ctx context.Context, tx *Tx, caseID, id int64, selections []Selection) error {
	var declinedID sql.NullInt64
	if err := tx.QueryRowContext(ctx, `SELECT revises_id FROM change_orders WHERE id = ?`, id).Scan(&declinedID); err != nil {
		return fmt.Errorf("find the change order this draft revises: %w", err)
	}
	if declinedID.Valid {
		returnToDeclinedOrder(tx, id, declinedID.Int64)
	}
	if err := billSelectionLines(ctx, tx, id, selections, nil); err != nil {
		return err
	}
	if err := reopenIssuesOfUnsentOrder(ctx, tx, id); err != nil {
		return err
	}
	if err := writeChangeOrderDetails(ctx, tx, caseID, id, ChangeOrderInput{}, ""); err != nil {
		return err
	}
	if err := tx.execTogether(ctx, []statement{
		{`UPDATE crew_issues SET change_order_id = NULL WHERE change_order_id = ?`, []any{id}},
		{`UPDATE client_requests SET status = ?, change_order_id = NULL, resolved_at = NULL WHERE change_order_id = ?`, []any{ClientRequestReceived, id}},
		{`UPDATE cases SET last_shown_change_order_number = GREATEST(last_shown_change_order_number, o.number)
			  FROM change_orders o
			  WHERE o.id = ? AND cases.id = o.case_id
			    AND (o.sent_at IS NOT NULL OR EXISTS (SELECT 1 FROM share_links WHERE kind = ? AND target_id = o.id))`, []any{id, ShareChangeOrder}},
		{`DELETE FROM change_orders WHERE id = ?`, []any{id}},
	}); err != nil {
		return fmt.Errorf("delete change order: %w", err)
	}

	return nil
}

func reopenIssuesOfUnsentOrder(ctx context.Context, tx *Tx, id int64) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE crew_issues SET status = ?, handled_at = NULL WHERE change_order_id = ? AND status = ? AND reply = '' AND todo_id IS NULL`,
		CrewIssueOpen, id, CrewIssueHandled); err != nil {
		return fmt.Errorf("reopen crew issue of unsent change order: %w", err)
	}
	return nil
}

func (s *Store) ParkChangeOrder(ctx context.Context, id int64) (ChangeOrder, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		caseID, status, err := changeOrderState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != ChangeOrderDraft {
			return fmt.Errorf("%w: only a draft change order can be set aside", ErrWrongState)
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx, `UPDATE change_orders SET parked_at = ? WHERE id = ?`, now, id); err != nil {
			return fmt.Errorf("park change order: %w", err)
		}
		if err := reopenIssuesOfUnsentOrder(ctx, tx, id); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return ChangeOrder{}, err
	}
	return s.loadChangeOrder(ctx, id)
}

func unparkChangeOrder(tx *Tx, id int64, now string) {
	tx.later(`WITH resumed AS (UPDATE change_orders SET parked_at = NULL WHERE id = ? AND parked_at IS NOT NULL RETURNING id)
		 UPDATE crew_issues SET status = ?, handled_at = ? WHERE change_order_id IN (SELECT id FROM resumed) AND status = ?`,
		id, CrewIssueHandled, now, CrewIssueOpen)
}

func (s *Store) QuoteTaxRate(ctx context.Context, caseID int64) (taxRate int, signed bool, err error) {
	return quoteTaxRate(ctx, s.db, caseID)
}

func changeOrderTaxRate(ctx context.Context, q scopeQueryer, caseID int64) (int, error) {
	taxRate, _, err := quoteTaxRate(ctx, q, caseID)
	return taxRate, err
}

func quoteTaxRate(ctx context.Context, q scopeQueryer, caseID int64) (taxRate int, signed bool, err error) {
	err = q.QueryRowContext(ctx,
		`SELECT tax_rate, status = ? FROM quotes WHERE case_id = ? ORDER BY status = ? DESC, version DESC LIMIT 1`,
		QuoteConfirmed, caseID, QuoteConfirmed).Scan(&taxRate, &signed)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, false, nil
	}
	if err != nil {
		return 0, false, fmt.Errorf("load quote tax rate: %w", err)
	}
	return taxRate, signed, nil
}

func applyChangeOrderAmounts(ctx context.Context, tx *Tx, caseID, id int64, items []domain.LineItem) error {
	taxRate, err := changeOrderTaxRate(ctx, tx, caseID)
	if err != nil {
		return err
	}
	subtotal := domain.Total(items)
	tax := domain.Tax(subtotal, taxRate)
	tx.later(`UPDATE change_orders SET total = ?, tax_rate = ?, tax = ? WHERE id = ?`, subtotal+tax, taxRate, tax, id)
	return nil
}

func writeChangeOrderDetails(ctx context.Context, tx *Tx, caseID, id int64, input ChangeOrderInput, now string) error {
	if err := replaceChangeOrderItems(ctx, tx, id, input.Items, now); err != nil {
		return err
	}
	tx.later(`UPDATE photos SET change_order_id = NULL WHERE change_order_id = ?`, id)
	return attachPhotos(ctx, tx, caseID, input.PhotoIDs, photoOwnerChangeOrder, id)
}

func (s *Store) SendChangeOrder(ctx context.Context, id int64) (ChangeOrder, error) {
	var token string
	err := s.inTx(ctx, func(tx *Tx) error {
		caseID, status, err := changeOrderState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != ChangeOrderDraft && status != ChangeOrderSent {
			return fmt.Errorf("%w: change order is already decided", ErrWrongState)
		}
		items, err := loadItems(ctx, tx, ownerChangeOrder, id)
		if err != nil {
			return err
		}
		if len(items) == 0 {
			return fmt.Errorf("%w: change order has no items", ErrInvalid)
		}
		now := s.timestamp()
		if status == ChangeOrderDraft {
			replyBy, err := s.replyDeadline(ctx, tx, id)
			if err != nil {
				return err
			}
			if err := learnCatalog(ctx, tx, caseID, ownerChangeOrder, id, items, now); err != nil {
				return err
			}
			if err := applyChangeOrderAmounts(ctx, tx, caseID, id, items); err != nil {
				return err
			}
			tx.later(`UPDATE change_orders SET sent_at = ?, reply_by = ? WHERE id = ?`, now, replyBy, id)
		}
		tx.later(`UPDATE change_orders SET status = ? WHERE id = ?`, ChangeOrderSent, id)
		unparkChangeOrder(tx, id, now)
		if token, err = ensureShareLink(ctx, tx, caseID, ShareChangeOrder, id, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return ChangeOrder{}, err
	}
	return answer(s, ChangeOrder{ID: id, ShareToken: token}, func() (ChangeOrder, error) { return s.loadChangeOrder(ctx, id) })
}

func (s *Store) WithdrawChangeOrder(ctx context.Context, id int64) (ChangeOrder, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		caseID, status, err := changeOrderState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != ChangeOrderSent {
			return fmt.Errorf("%w: only a sent change order can be withdrawn", ErrWrongState)
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx, `UPDATE change_orders SET status = ?, last_reminded_at = NULL, remind_count = 0 WHERE id = ?`, ChangeOrderDraft, id); err != nil {
			return fmt.Errorf("withdraw change order: %w", err)
		}
		if err := revokeShareLinks(ctx, tx, ShareChangeOrder, id, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return ChangeOrder{}, err
	}
	return s.loadChangeOrder(ctx, id)
}

func (s *Store) DecideChangeOrder(ctx context.Context, id int64, approve bool, rejectReason string, by Requester) (ChangeOrder, error) {
	name, err := signerName(by.Name)
	if err != nil {
		return ChangeOrder{}, err
	}
	if err := validateSignature(by.Signature); err != nil {
		return ChangeOrder{}, err
	}
	rejectReason = strings.TrimSpace(rejectReason)
	if tooLong(rejectReason, maxRejectReasonRunes) {
		return ChangeOrder{}, fmt.Errorf("%w: reject reason is too long", ErrInvalid)
	}
	next := ChangeOrderApproved
	if !approve {
		next = ChangeOrderRejected
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, status, err := changeOrderState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != ChangeOrderSent {
			return fmt.Errorf("%w: change order is not awaiting a decision", ErrWrongState)
		}
		if approve {
			if err := ensureLinkSeen(ctx, tx, ShareChangeOrder, id, by.Seen); err != nil {
				return err
			}
		}
		now := s.timestamp()
		tx.later(`UPDATE change_orders SET status = ?, decided_at = ?, decided_by = ?, decided_ip = ?, decided_user_agent = ?, reject_reason = ?
			 WHERE id = ?`,
			next, now, name, by.IP, by.UserAgent, rejectReason, id)
		if approve {
			if err := applyChangeOrderToPayments(ctx, tx, caseID, id, now); err != nil {
				return err
			}
			if err := saveSignature(ctx, tx, SignChangeOrder, id, caseID, by.Signature, now); err != nil {
				return err
			}
			offerShiftForChangeOrder(tx, id, now)
			if err := s.extendFinishForChangeOrder(ctx, tx, caseID, id); err != nil {
				return err
			}
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return ChangeOrder{}, err
	}
	return answer(s, ChangeOrder{ID: id}, func() (ChangeOrder, error) { return s.loadChangeOrder(ctx, id) })
}

func changeOrderState(ctx context.Context, tx *Tx, id int64) (int64, ChangeOrderStatus, error) {
	var caseID int64
	var status ChangeOrderStatus
	err := tx.QueryRowContext(ctx, `SELECT case_id, status FROM change_orders WHERE id = ? FOR UPDATE`, id).Scan(&caseID, &status)
	if err != nil {
		return 0, "", notFoundIfNoRows(err)
	}
	return caseID, status, nil
}

func nonNilIDs(ids []int64) []int64 {
	if ids == nil {
		return []int64{}
	}
	return ids
}

const maxChangeOrderReplyDays = 30

func (s *Store) replyDeadline(ctx context.Context, tx *Tx, id int64) (string, error) {
	var days int
	if err := tx.QueryRowContext(ctx, `SELECT reply_days FROM change_orders WHERE id = ?`, id).Scan(&days); err != nil {
		return "", fmt.Errorf("read reply days: %w", err)
	}
	if days == 0 {
		return "", nil
	}
	return s.Now().In(domain.Taipei).AddDate(0, 0, days).Format(time.DateOnly), nil
}
