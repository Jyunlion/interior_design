package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type UninvoicedPayment struct {
	PaymentID    int64         `json:"paymentId"`
	MilestoneID  int64         `json:"milestoneId"`
	CaseID       int64         `json:"caseId"`
	CaseName     string        `json:"caseName"`
	Name         string        `json:"name"`
	Label        string        `json:"label"`
	Kind         MilestoneKind `json:"kind"`
	Amount       int64         `json:"amount"`
	PaidOn       string        `json:"paidOn"`
	Method       PaymentMethod `json:"method"`
	AccountLast5 string        `json:"accountLast5"`
	ClientName   string        `json:"clientName"`
	InvoiceInfo  *InvoiceInfo  `json:"invoiceInfo"`
}

func (s *Store) UninvoicedPayments(ctx context.Context, monthStart *time.Time) ([]UninvoicedPayment, error) {
	query := `SELECT p.id, m.id, c.id, c.name, m.name, ` + installmentLabel + `, m.kind, p.amount, p.paid_at, p.method, p.account_last5, c.client_name, ` + qualifiedInvoiceInfoColumns + `
		 FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id JOIN ` + realCases + ` c ON c.id = m.case_id
		 WHERE TRIM(p.receipt_no) = '' AND NOT p.invoice_not_needed`
	args := []any{}
	if monthStart != nil {
		query += ` AND p.paid_at >= ? AND p.paid_at < ?`
		args = append(args, formatTime(*monthStart), formatTime(monthStart.AddDate(0, 1, 0)))
	}
	rows, err := s.db.QueryContext(ctx, query+` ORDER BY p.paid_at, p.id`, args...)
	if err != nil {
		return nil, fmt.Errorf("list uninvoiced payments: %w", err)
	}
	defer func() { _ = rows.Close() }()
	payments := []UninvoicedPayment{}
	for rows.Next() {
		var payment UninvoicedPayment
		var paidAt sql.NullString
		var invoice invoiceInfoScan
		targets := []any{&payment.PaymentID, &payment.MilestoneID, &payment.CaseID, &payment.CaseName, &payment.Name, &payment.Label, &payment.Kind,
			&payment.Amount, &paidAt, &payment.Method, &payment.AccountLast5, &payment.ClientName}
		if err := rows.Scan(append(targets, invoice.targets()...)...); err != nil {
			return nil, fmt.Errorf("scan uninvoiced payment: %w", err)
		}
		payment.InvoiceInfo = invoice.result()
		if paid := parseTime(paidAt); paid != nil {
			payment.PaidOn = paid.In(domain.Taipei).Format(time.DateOnly)
		}
		payments = append(payments, payment)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate uninvoiced payments: %w", err)
	}
	return payments, nil
}
