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

const (
	TaxPeriodRefundSection = "銷貨退回及折讓"
	TaxPeriodRefundHint    = "記得開立折讓證明單"
)

type TaxPeriodRefund struct {
	RefundID   int64  `json:"refundId"`
	CaseID     int64  `json:"caseId"`
	CaseName   string `json:"caseName"`
	RefundedOn string `json:"refundedOn"`
	Amount     int64  `json:"amount"`
	Net        int64  `json:"net"`
	Tax        int64  `json:"tax"`

	CreditNoteNo      string `json:"creditNoteNo"`
	OriginalInvoiceNo string `json:"originalInvoiceNo"`
}

func (t *TaxPeriodTotals) add(amount, net, tax int64) {
	t.Count++
	t.Amount += amount
	t.Net += net
	t.Tax += tax
}

func (t TaxPeriodTotals) minus(other TaxPeriodTotals) TaxPeriodTotals {
	return TaxPeriodTotals{Count: t.Count, Amount: t.Amount - other.Amount, Net: t.Net - other.Net, Tax: t.Tax - other.Tax}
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
	Refunds         []TaxPeriodRefund  `json:"refunds"`
	RefundTotals    TaxPeriodTotals    `json:"refundTotals"`
	OutputTotals    TaxPeriodTotals    `json:"outputTotals"`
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
		Refunds:  []TaxPeriodRefund{},
		Inputs:   []TaxPeriodInput{},
	}
	var studio Studio
	var refunds []refundMove
	err := s.Together(ctx,
		readInto(&studio, s.GetStudio),
		func(ctx context.Context) error { return s.addTaxPeriodPayments(ctx, &report, start, end) },
		readInto(&refunds, func(ctx context.Context) ([]refundMove, error) {
			return s.refundMoves(ctx, start.Format(time.DateOnly), end.Format(time.DateOnly))
		}),
		func(ctx context.Context) error { return s.addTaxPeriodInputs(ctx, &report, start, end) })
	if err != nil {
		return TaxPeriodReport{}, err
	}
	report.IssuesInvoices = studio.IssuesInvoices
	report.addRefunds(refunds)
	report.OutputTotals = report.Totals.minus(report.RefundTotals)
	report.EstimatedTax = report.OutputTotals.Tax - report.InputTotals.Tax
	return report, nil
}

func (s *Store) addTaxPeriodPayments(ctx context.Context, report *TaxPeriodReport, start, end time.Time) error {
	rows, err := s.db.QueryContext(ctx,
		`SELECT p.id, c.id, c.name, `+installmentLabel+`, m.kind, p.paid_at, p.receipt_no, p.amount, p.invoice_not_needed
		 FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id JOIN `+realCases+` c ON c.id = m.case_id
		 WHERE p.paid_at >= ? AND p.paid_at < ?
		 ORDER BY p.paid_at, p.id`, formatTime(start), formatTime(end))
	if err != nil {
		return fmt.Errorf("list tax period payments: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var payment TaxPeriodPayment
		var paidAt sql.NullString
		var invoiceNotNeeded bool
		if err := rows.Scan(&payment.PaymentID, &payment.CaseID, &payment.CaseName, &payment.Name, &payment.Kind,
			&paidAt, &payment.ReceiptNo, &payment.Amount, &invoiceNotNeeded); err != nil {
			return fmt.Errorf("scan tax period payment: %w", err)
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
		report.Totals.add(payment.Amount, payment.Net, payment.Tax)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate tax period payments: %w", err)
	}
	return nil
}

func (report *TaxPeriodReport) addRefunds(moves []refundMove) {
	for _, m := range moves {
		if !m.invoiced {
			continue
		}
		refund := TaxPeriodRefund{RefundID: m.id, CaseID: m.caseID, CaseName: m.caseName, RefundedOn: m.refundedOn, Amount: m.amount, CreditNoteNo: m.creditNoteNo, OriginalInvoiceNo: m.originalInvoiceNo}
		refund.Net, refund.Tax = domain.SplitTaxIncluded(refund.Amount)
		report.Refunds = append(report.Refunds, refund)
		report.RefundTotals.add(refund.Amount, refund.Net, refund.Tax)
	}
}

func (s *Store) addTaxPeriodInputs(ctx context.Context, report *TaxPeriodReport, start, end time.Time) error {
	rows, err := s.db.QueryContext(ctx,
		`SELECT e.id, c.id, c.name, e.spent_on, e.payee, e.invoice_no, e.reimbursable, e.amount
		 FROM case_expenses e JOIN `+realCases+` c ON c.id = e.case_id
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
		report.InputTotals.add(input.Amount, input.Net, input.Tax)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate tax period inputs: %w", err)
	}
	return nil
}
