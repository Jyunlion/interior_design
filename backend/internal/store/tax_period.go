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

type TaxPeriodInput struct {
	ExpenseID int64  `json:"expenseId"`
	CaseID    int64  `json:"caseId"`
	CaseName  string `json:"caseName"`
	SpentOn   string `json:"spentOn"`
	Payee     string `json:"payee"`
	InvoiceNo string `json:"invoiceNo"`
	Advance   bool   `json:"advance"`
	Amount    int64  `json:"amount"`
	Net       int64  `json:"net"`
	Tax       int64  `json:"tax"`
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
	Inputs          []TaxPeriodInput   `json:"inputs"`
	InputTotals     TaxPeriodTotals    `json:"inputTotals"`
	EstimatedTax    int64              `json:"estimatedTax"`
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
		Inputs:   []TaxPeriodInput{},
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
	if err := s.addTaxPeriodInputs(ctx, &report, start, end); err != nil {
		return TaxPeriodReport{}, err
	}
	report.EstimatedTax = report.Totals.Tax - report.InputTotals.Tax
	return report, nil
}

func (s *Store) addTaxPeriodInputs(ctx context.Context, report *TaxPeriodReport, start, end time.Time) error {
	rows, err := s.db.QueryContext(ctx,
		`SELECT e.id, c.id, c.name, e.spent_on, e.payee, e.invoice_no, e.reimbursable, e.amount
		 FROM case_expenses e JOIN cases c ON c.id = e.case_id
		 WHERE TRIM(e.invoice_no) <> '' AND e.spent_on >= ? AND e.spent_on < ?
		 ORDER BY e.spent_on, e.id`, start.Format(time.DateOnly), end.Format(time.DateOnly))
	if err != nil {
		return fmt.Errorf("list tax period inputs: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var input TaxPeriodInput
		if err := rows.Scan(&input.ExpenseID, &input.CaseID, &input.CaseName, &input.SpentOn, &input.Payee,
			&input.InvoiceNo, &input.Advance, &input.Amount); err != nil {
			return fmt.Errorf("scan tax period input: %w", err)
		}
		input.InvoiceNo = strings.TrimSpace(input.InvoiceNo)
		input.Net, input.Tax = domain.SplitTaxIncluded(input.Amount)
		report.Inputs = append(report.Inputs, input)
		report.InputTotals.Count++
		report.InputTotals.Amount += input.Amount
		report.InputTotals.Net += input.Net
		report.InputTotals.Tax += input.Tax
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate tax period inputs: %w", err)
	}
	return nil
}
