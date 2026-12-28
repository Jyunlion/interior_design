package store

import (
	"context"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type SameDayPayments struct {
	PayOn string `json:"payOn"`
	Count int    `json:"count"`
	Total int64  `json:"total"`

	NameOnly bool `json:"nameOnly,omitempty"`
}

func (s *Store) uninvoicedPayments(ctx context.Context) ([]domain.UninvoicedPayment, error) {
	payments := []domain.UninvoicedPayment{}
	err := eachRow(ctx, s.db, "payments without an invoice",
		`SELECT e.id, e.case_id, e.trade, e.payee, e.amount, e.paid = 1, COALESCE(e.expected_pay_on, ''), COALESCE(k.resolved_at, '')
		 FROM case_expenses e LEFT JOIN crew_claims k ON k.expense_id = e.id
		 WHERE (e.paid = 0 OR e.paid_on = ?) AND btrim(e.invoice_no) = '' AND e.amount < ? AND `+notOfSample("e.case_id")+`
		 ORDER BY e.id`, []any{s.today(), domain.AskBookkeeperFrom},
		func(row rowScanner) error {
			var payment domain.UninvoicedPayment
			var expectedPayOn, claimRecordedAt string
			if err := row.Scan(&payment.ExpenseID, &payment.Place.CaseID, &payment.Place.Trade, &payment.Payee, &payment.Amount, &payment.Paid, &expectedPayOn, &claimRecordedAt); err != nil {
				return err
			}
			if !payment.Paid {
				_, payment.DueOn = unpaidDueOn(expectedPayOn, claimRecordedAt)
			}
			if !domain.LooksLikeSupplier(payment.Payee) {
				payments = append(payments, payment)
			}
			return nil
		})
	return payments, err
}

func reachedSameDay(payments []domain.UninvoicedPayment, book domain.PayeeBook, today string) map[int64]*SameDayPayments {
	reached := map[int64]*SameDayPayments{}
	for id, day := range domain.ReachedTogether(payments, book, today) {
		reached[id] = &SameDayPayments{PayOn: day.PayOn, Count: day.Count, Total: day.Total, NameOnly: day.NameOnly}
	}
	return reached
}

func markSameDay(payables []Payable, reached map[int64]*SameDayPayments) {
	for i := range payables {
		if payables[i].MayWithhold {
			payables[i].SameDay = reached[payables[i].ExpenseID]
		}
	}
}

func (s *Store) CaseExpenses(ctx context.Context, caseID int64) ([]Expense, error) {
	var expenses []Expense
	var uninvoiced []domain.UninvoicedPayment
	var book domain.PayeeBook
	err := s.TogetherWithMain(ctx,
		readInto(&expenses, func(ctx context.Context) ([]Expense, error) { return s.ListExpenses(ctx, caseID) }),
		readInto(&uninvoiced, s.uninvoicedPayments),
		readInto(&book, s.crewPayeeBook),
	)
	if err != nil {
		return nil, err
	}
	reached := reachedSameDay(uninvoiced, book, s.today())
	for i := range expenses {
		if expenses[i].MayWithhold {
			expenses[i].SameDay = reached[expenses[i].ID]
		}
	}
	return expenses, nil
}
