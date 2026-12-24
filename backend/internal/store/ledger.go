package store

import (
	"context"
	"database/sql"
	"fmt"
	"sort"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	LedgerIncome  = "income"
	LedgerExpense = "expense"

	LedgerDepositPaid   = "deposit_paid"
	LedgerDepositRefund = "deposit_refund"

	LedgerClientRefund = "client_refund"
)

var ledgerKindOrder = map[string]int{LedgerIncome: 0, LedgerClientRefund: 1, LedgerExpense: 2, LedgerDepositPaid: 3, LedgerDepositRefund: 4}

type LedgerEntry struct {
	Date         string `json:"date"`
	Kind         string `json:"kind"`
	CaseName     string `json:"caseName"`
	Counterparty string `json:"counterparty"`
	Item         string `json:"item"`
	Trade        string `json:"trade"`
	Amount       int64  `json:"amount"`
	Paid         bool   `json:"paid"`
	PaidOn       string `json:"paidOn"`
	Note         string `json:"note"`
	ReceiptNo    string `json:"receiptNo"`
	Advance      bool   `json:"advance"`
	Withheld     int64  `json:"withheld"`

	Method       PaymentMethod `json:"method"`
	AccountLast5 string        `json:"accountLast5"`

	InvoiceNotNeeded bool `json:"invoiceNotNeeded"`
}

func ParseLedgerMonth(month string) (time.Time, error) {
	start, err := time.ParseInLocation("2006-01", month, domain.Taipei)
	if err != nil || start.Year() < 2000 || start.Year() > 2100 {
		return time.Time{}, fmt.Errorf("%w: month must be YYYY-MM", ErrInvalid)
	}
	return start, nil
}

func (s *Store) Ledger(ctx context.Context, monthStart time.Time) ([]LedgerEntry, error) {
	monthEnd := monthStart.AddDate(0, 1, 0)
	entries, err := s.ledgerIncome(ctx, monthStart, monthEnd)
	if err != nil {
		return nil, err
	}
	expenses, err := s.ledgerExpenses(ctx, monthStart, monthEnd)
	if err != nil {
		return nil, err
	}
	entries = append(entries, expenses...)
	deposits, err := s.ledgerDeposits(ctx, monthStart, monthEnd)
	if err != nil {
		return nil, err
	}
	entries = append(entries, deposits...)
	refunds, err := s.ledgerRefunds(ctx, monthStart, monthEnd)
	if err != nil {
		return nil, err
	}
	entries = append(entries, refunds...)
	sort.SliceStable(entries, func(i, j int) bool {
		if entries[i].Date != entries[j].Date {
			return entries[i].Date < entries[j].Date
		}
		return ledgerKindOrder[entries[i].Kind] < ledgerKindOrder[entries[j].Kind]
	})
	return entries, nil
}

func (s *Store) ledgerIncome(ctx context.Context, from, to time.Time) ([]LedgerEntry, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT p.paid_at, c.name, c.client_name, `+installmentLabel+`, p.amount, p.receipt_no, m.kind = 'advance', p.method, p.account_last5, p.invoice_not_needed
		 FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id JOIN `+realCases+` c ON c.id = m.case_id
		 WHERE p.paid_at >= ? AND p.paid_at < ?
		 ORDER BY p.paid_at, p.id`, formatTime(from), formatTime(to))
	if err != nil {
		return nil, fmt.Errorf("list ledger income: %w", err)
	}
	defer func() { _ = rows.Close() }()
	entries := []LedgerEntry{}
	for rows.Next() {
		entry := LedgerEntry{Kind: LedgerIncome, Paid: true}
		var paidAt sql.NullString
		if err := rows.Scan(&paidAt, &entry.CaseName, &entry.Counterparty, &entry.Item, &entry.Amount, &entry.ReceiptNo, &entry.Advance, &entry.Method, &entry.AccountLast5, &entry.InvoiceNotNeeded); err != nil {
			return nil, fmt.Errorf("scan ledger income: %w", err)
		}
		if paid := parseTime(paidAt); paid != nil {
			entry.Date = paid.In(domain.Taipei).Format(time.DateOnly)
			entry.PaidOn = entry.Date
		}
		entries = append(entries, entry)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate ledger income: %w", err)
	}
	return entries, nil
}

func (s *Store) ledgerExpenses(ctx context.Context, from, to time.Time) ([]LedgerEntry, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT e.spent_on, c.name, e.payee, e.trade, e.amount, e.paid, COALESCE(e.paid_on, ''), e.note, e.reimbursable
		 FROM case_expenses e JOIN `+realCases+` c ON c.id = e.case_id
		 WHERE e.spent_on >= ? AND e.spent_on < ?
		 ORDER BY e.spent_on, e.id`, from.Format(time.DateOnly), to.Format(time.DateOnly))
	if err != nil {
		return nil, fmt.Errorf("list ledger expenses: %w", err)
	}
	defer func() { _ = rows.Close() }()
	entries := []LedgerEntry{}
	for rows.Next() {
		entry := LedgerEntry{Kind: LedgerExpense}
		var paid int64
		if err := rows.Scan(&entry.Date, &entry.CaseName, &entry.Counterparty, &entry.Trade, &entry.Amount, &paid, &entry.PaidOn, &entry.Note, &entry.Advance); err != nil {
			return nil, fmt.Errorf("scan ledger expense: %w", err)
		}
		entry.Paid = paid == 1
		entries = append(entries, entry)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate ledger expenses: %w", err)
	}
	return entries, nil
}

func (s *Store) ledgerDeposits(ctx context.Context, from, to time.Time) ([]LedgerEntry, error) {
	moves, err := s.listDepositMoves(ctx, from.Format(time.DateOnly), to.Format(time.DateOnly))
	if err != nil {
		return nil, err
	}
	entries := make([]LedgerEntry, 0, len(moves))
	for _, m := range moves {
		entry := LedgerEntry{Date: m.On, Kind: LedgerDepositPaid, CaseName: m.CaseName, Counterparty: m.Payee, Item: "押金", Amount: m.Amount, Paid: true, PaidOn: m.On, Note: m.Note}
		if m.Refund {
			entry.Kind = LedgerDepositRefund
			entry.Withheld = m.Withheld
		}
		entries = append(entries, entry)
	}
	return entries, nil
}

func (s *Store) ledgerRefunds(ctx context.Context, from, to time.Time) ([]LedgerEntry, error) {
	moves, err := s.refundMoves(ctx, from.Format(time.DateOnly), to.Format(time.DateOnly))
	if err != nil {
		return nil, err
	}
	entries := make([]LedgerEntry, 0, len(moves))
	for _, m := range moves {
		entries = append(entries, LedgerEntry{
			Date: m.refundedOn, Kind: LedgerClientRefund, CaseName: m.caseName, Counterparty: m.clientName, Item: ClientRefundItem,
			Amount: -m.amount, Paid: true, PaidOn: m.refundedOn, Note: m.note, Method: m.method,
		})
	}
	return entries, nil
}
