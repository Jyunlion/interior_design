package store

import (
	"context"
	"fmt"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const payNoticeDays = 7

const (
	PayNoticeWaiting   = "waiting"
	PayNoticeTold      = "told"
	PayNoticeNotNeeded = "notNeeded"
)

type PayNotice struct {
	Name   string    `json:"name"`
	PaidOn string    `json:"paidOn"`
	ByCash bool      `json:"byCash,omitempty"`
	Total  int64     `json:"total"`
	Items  []Payable `json:"items"`
}

type PayNoticesInput struct {
	ExpenseIDs []int64 `json:"expenseIds"`
	State      string  `json:"state"`
}

func (item Payable) place() domain.WorkPlace {
	return domain.WorkPlace{CaseID: item.CaseID, Trade: item.Trade}
}

func placesOf(items []Payable) []domain.WorkPlace {
	places := make([]domain.WorkPlace, len(items))
	for i, item := range items {
		places[i] = item.place()
	}
	return places
}

func (item Payable) personKey(book domain.PayeeBook) string {
	return book.PersonKeyAt(item.Payee, item.place())
}

func expectPayNotices(tx *Tx, expenseIDs []int64, byCash bool) {
	if len(expenseIDs) > 0 {
		tx.later(`INSERT INTO crew_pay_notices (expense_id, by_cash) SELECT unnest(?::bigint[]), ? ON CONFLICT (expense_id) DO UPDATE SET by_cash = EXCLUDED.by_cash, settled_at = NULL`, expenseIDs, byCash)
	}
}

func (s *Store) crewsNotToldOfPayment(ctx context.Context, today string) ([]PayNotice, error) {
	type payment struct {
		Payable
		byCash bool
	}
	payments := []payment{}
	err := eachRow(ctx, s.db, "payments without a notice",
		`SELECT n.by_cash, e.id, c.id, c.name, c.archived_at IS NOT NULL, e.payee, e.trade, e.amount, e.spent_on, e.paid_on, e.note
		 FROM crew_pay_notices n JOIN case_expenses e ON e.id = n.expense_id JOIN `+realCases+` c ON c.id = e.case_id
		 WHERE n.settled_at IS NULL AND e.paid = 1 AND e.paid_on >= ? AND btrim(e.payee) <> '' ORDER BY e.paid_on, e.id`, []any{shiftDate(today, -payNoticeDays)},
		func(row rowScanner) error {
			var paid payment
			err := row.Scan(&paid.byCash, &paid.ExpenseID, &paid.CaseID, &paid.CaseName, &paid.CaseArchived, &paid.Payee, &paid.Trade, &paid.Amount, &paid.SpentOn, &paid.PaidOn, &paid.Note)
			payments = append(payments, paid)
			return err
		})
	notices := []PayNotice{}
	if err != nil || len(payments) == 0 {
		return notices, err
	}
	book, err := s.crewPayeeBook(ctx)
	if err != nil {
		return nil, err
	}
	type transfer struct {
		person string
		paidOn string
		byCash bool
	}
	places := map[transfer]int{}
	for _, paid := range payments {
		name, contactID := personOf(book, paid.Payee)
		if contactID == 0 && domain.LooksLikeSupplier(paid.Payee) {
			continue
		}
		key := transfer{paid.personKey(book), paid.PaidOn, paid.byCash}
		at, known := places[key]
		if !known {
			at = len(notices)
			places[key] = at
			notices = append(notices, PayNotice{Name: name, PaidOn: paid.PaidOn, ByCash: paid.byCash})
		}
		notices[at].Items = append(notices[at].Items, paid.Payable)
		notices[at].Total += paid.Amount
	}
	return notices, nil
}

func (s *Store) SettlePayNotices(ctx context.Context, input PayNoticesInput) error {
	if len(input.ExpenseIDs) == 0 || len(input.ExpenseIDs) > maxBulkExpenses {
		return fmt.Errorf("%w: choose between 1 and 500 expenses", ErrInvalid)
	}
	now := s.timestamp()
	return s.inTx(ctx, func(tx *Tx) error {
		switch input.State {
		case PayNoticeWaiting:
			tx.later(`UPDATE crew_pay_notices SET settled_at = NULL WHERE expense_id = ANY(?)`, input.ExpenseIDs)
			tx.later(`UPDATE crew_payouts SET told_at = NULL WHERE id IN (SELECT payout_id FROM crew_payout_expenses WHERE expense_id = ANY(?))`, input.ExpenseIDs)
		case PayNoticeTold:
			settlePayNotices(tx, input.ExpenseIDs, now)
			tx.later(`UPDATE crew_payouts p SET told_at = ? WHERE p.paid_at IS NOT NULL AND p.told_at IS NULL
				AND EXISTS (SELECT 1 FROM crew_payout_expenses x WHERE x.payout_id = p.id AND x.expense_id = ANY(?))
				AND NOT EXISTS (SELECT 1 FROM crew_payout_expenses x WHERE x.payout_id = p.id AND x.expense_id <> ALL(?))`, now, input.ExpenseIDs, input.ExpenseIDs)
		case PayNoticeNotNeeded:
			settlePayNotices(tx, input.ExpenseIDs, now)
		default:
			return fmt.Errorf("%w: unknown payment notice state", ErrInvalid)
		}
		return nil
	})
}

func settlePayNotices(tx *Tx, expenseIDs []int64, now string) {
	tx.later(`UPDATE crew_pay_notices SET settled_at = COALESCE(settled_at, ?) WHERE expense_id = ANY(?)`, now, expenseIDs)
}

func settlePayNoticesOfPayouts(tx *Tx, payoutIDs []int64, now string) {
	tx.later(`UPDATE crew_pay_notices SET settled_at = COALESCE(settled_at, ?) WHERE expense_id IN (SELECT x.expense_id FROM crew_payout_expenses x JOIN crew_payouts p ON p.id = x.payout_id WHERE p.paid_at IS NOT NULL AND p.id = ANY(?))`, now, payoutIDs)
}
