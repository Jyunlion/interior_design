package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type TaxPeriodPayment struct {
	PaymentID int64         `json:"paymentId"`
	CaseID    int64         `json:"caseId"`
	CaseName  string        `json:"caseName"`
	Name      string        `json:"name"`
	Kind      MilestoneKind `json:"kind"`
	PaidOn    string        `json:"paidOn"`
	ReceiptNo string        `json:"receiptNo"`
	Amount    int64         `json:"amount"`
	Net       int64         `json:"net"`
	Tax       int64         `json:"tax"`
}

type TaxPeriodTotals struct {
	Count  int   `json:"count"`
	Amount int64 `json:"amount"`
	Net    int64 `json:"net"`
	Tax    int64 `json:"tax"`
}

type TaxPeriodReport struct {
	Period          string             `json:"period"`
	From            string             `json:"from"`
	To              string             `json:"to"`
	IssuesInvoices  bool               `json:"issuesInvoices"`
	Invoiced        []TaxPeriodPayment `json:"invoiced"`
	Totals          TaxPeriodTotals    `json:"totals"`
	UninvoicedCount int                `json:"uninvoicedCount"`
	UninvoicedTotal int64              `json:"uninvoicedTotal"`
}

func ParseTaxPeriod(period string) (time.Time, error) {
	start, err := ParseLedgerMonth(period)
	if err != nil || start.Month()%2 == 0 {
		return time.Time{}, fmt.Errorf("%w: period must be YYYY-MM starting on an odd month", ErrInvalid)
	}
	return start, nil
}

func (s *Store) TaxPeriodReport(ctx context.Context, start time.Time) (TaxPeriodReport, error) {
	end := start.AddDate(0, 2, 0)
	report := TaxPeriodReport{
		Period:   start.Format("2006-01"),
		From:     start.Format(time.DateOnly),
		To:       end.AddDate(0, 0, -1).Format(time.DateOnly),
		Invoiced: []TaxPeriodPayment{},
	}
	studio, err := s.GetStudio(ctx)
	if err != nil {
		return TaxPeriodReport{}, err
	}
	report.IssuesInvoices = studio.IssuesInvoices
	rows, err := s.db.QueryContext(ctx,
		`SELECT p.id, c.id, c.name, m.name, m.kind, p.paid_at, p.receipt_no, p.amount, p.invoice_not_needed
		 FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id JOIN cases c ON c.id = m.case_id
		 WHERE p.paid_at >= ? AND p.paid_at < ?
		 ORDER BY p.paid_at, p.id`, formatTime(start), formatTime(end))
	if err != nil {
		return TaxPeriodReport{}, fmt.Errorf("list tax period payments: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var payment TaxPeriodPayment
		var paidAt sql.NullString
		var invoiceNotNeeded bool
		if err := rows.Scan(&payment.PaymentID, &payment.CaseID, &payment.CaseName, &payment.Name, &payment.Kind,
			&paidAt, &payment.ReceiptNo, &payment.Amount, &invoiceNotNeeded); err != nil {
			return TaxPeriodReport{}, fmt.Errorf("scan tax period payment: %w", err)
		}
		payment.ReceiptNo = strings.TrimSpace(payment.ReceiptNo)
		if payment.ReceiptNo == "" {
			if !invoiceNotNeeded {
				report.UninvoicedCount++
				report.UninvoicedTotal += payment.Amount
			}
			continue
		}
		if paid := parseTime(paidAt); paid != nil {
			payment.PaidOn = paid.In(domain.Taipei).Format(time.DateOnly)
		}
		payment.Net, payment.Tax = domain.SplitTaxIncluded(payment.Amount)
		report.Invoiced = append(report.Invoiced, payment)
		report.Totals.Count++
		report.Totals.Amount += payment.Amount
		report.Totals.Net += payment.Net
		report.Totals.Tax += payment.Tax
	}
	if err := rows.Err(); err != nil {
		return TaxPeriodReport{}, fmt.Errorf("iterate tax period payments: %w", err)
	}
	return report, nil
}
