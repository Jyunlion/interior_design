package store

import (
	"context"
	"database/sql"
	"sort"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type YearEndList[T any] struct {
	Count  int   `json:"count"`
	Amount int64 `json:"amount"`
	Items  []T   `json:"items"`
}

func newYearEndList[T any]() YearEndList[T] {
	return YearEndList[T]{Items: []T{}}
}

func (l *YearEndList[T]) add(item T, amount int64) {
	l.Count++
	l.Amount += amount
	l.Items = append(l.Items, item)
}

type YearEndPayment struct {
	PaymentID int64  `json:"paymentId"`
	CaseID    int64  `json:"caseId"`
	CaseName  string `json:"caseName"`
	Name      string `json:"name"`
	PaidOn    string `json:"paidOn"`
	Amount    int64  `json:"amount"`
}

type YearEndRequest struct {
	MilestoneID int64  `json:"milestoneId"`
	CaseID      int64  `json:"caseId"`
	CaseName    string `json:"caseName"`
	Name        string `json:"name"`
	RequestedOn string `json:"requestedOn"`
	DaysOverdue int    `json:"daysOverdue"`
	Amount      int64  `json:"amount"`
}

type YearEndExpense struct {
	ExpenseID int64  `json:"expenseId"`
	CaseID    int64  `json:"caseId"`
	CaseName  string `json:"caseName"`
	SpentOn   string `json:"spentOn"`
	Payee     string `json:"payee"`
	Trade     string `json:"trade"`
	Amount    int64  `json:"amount"`
}

type YearEndPayee struct {
	Payee      string `json:"payee"`
	Count      int    `json:"count"`
	Paid       int64  `json:"paid"`
	LargeCount int    `json:"largeCount"`
}

type YearEndPeriod struct {
	Period           string `json:"period"`
	From             string `json:"from"`
	To               string `json:"to"`
	SalesCount       int    `json:"salesCount"`
	SalesAmount      int64  `json:"salesAmount"`
	SalesTax         int64  `json:"salesTax"`
	RefundCount      int    `json:"refundCount"`
	RefundAmount     int64  `json:"refundAmount"`
	RefundTax        int64  `json:"refundTax"`
	InputCount       int    `json:"inputCount"`
	InputTax         int64  `json:"inputTax"`
	EstimatedTax     int64  `json:"estimatedTax"`
	UninvoicedCount  int    `json:"uninvoicedCount"`
	UninvoicedAmount int64  `json:"uninvoicedAmount"`
}

type YearEndRefund struct {
	RefundID   int64         `json:"refundId"`
	CaseID     int64         `json:"caseId"`
	CaseName   string        `json:"caseName"`
	RefundedOn string        `json:"refundedOn"`
	Method     PaymentMethod `json:"method"`
	Amount     int64         `json:"amount"`
}

type YearEndLaborReceipt struct {
	ReceiptID int64  `json:"receiptId"`
	Payee     string `json:"payee"`
	PaidOn    string `json:"paidOn"`
	Count     int    `json:"count"`
	Amount    int64  `json:"amount"`
}

type YearEndCheck struct {
	Year                 string                       `json:"year"`
	From                 string                       `json:"from"`
	To                   string                       `json:"to"`
	AsOf                 string                       `json:"asOf"`
	IssuesInvoices       bool                         `json:"issuesInvoices"`
	HasTaxID             bool                         `json:"hasTaxId"`
	Uninvoiced           YearEndList[YearEndPayment]  `json:"uninvoiced"`
	UnpaidRequests       YearEndList[YearEndRequest]  `json:"unpaidRequests"`
	MissingReceipts      YearEndList[YearEndExpense]  `json:"missingReceipts"`
	MissingInputInvoices YearEndList[YearEndExpense]  `json:"missingInputInvoices"`
	UnlistedPayees       YearEndList[YearEndPayee]    `json:"unlistedPayees"`
	Periods              []YearEndPeriod              `json:"periods"`
	OpenOverpayments     YearEndList[OpenOverpayment] `json:"openOverpayments"`
	Refunds              YearEndList[YearEndRefund]   `json:"refunds"`

	LaborReceiptsMade     int                              `json:"laborReceiptsMade"`
	UnsignedLaborReceipts YearEndList[YearEndLaborReceipt] `json:"unsignedLaborReceipts"`
}

type yearEndExpenseRow struct {
	YearEndExpense
	paidOn    string
	invoiceNo string
	advance   bool
	hasPhoto  bool
	receipt   LaborReceiptMark
}

func (s *Store) YearEndCheck(ctx context.Context, year string) (YearEndCheck, error) {
	now := s.Now()
	start, err := ParseAnnualYear(year, now)
	if err != nil {
		return YearEndCheck{}, err
	}
	end := start.AddDate(1, 0, 0)
	asOf := end.Add(-time.Second)
	if now.Before(asOf) {
		asOf = now
	}
	check := YearEndCheck{
		Year:                 start.Format("2006"),
		From:                 start.Format(time.DateOnly),
		To:                   end.AddDate(0, 0, -1).Format(time.DateOnly),
		AsOf:                 asOf.In(domain.Taipei).Format(time.DateOnly),
		Uninvoiced:           newYearEndList[YearEndPayment](),
		UnpaidRequests:       newYearEndList[YearEndRequest](),
		MissingReceipts:      newYearEndList[YearEndExpense](),
		MissingInputInvoices: newYearEndList[YearEndExpense](),
		UnlistedPayees:       newYearEndList[YearEndPayee](),
		Periods:              yearEndPeriods(start, now),
		OpenOverpayments:     newYearEndList[OpenOverpayment](),
		Refunds:              newYearEndList[YearEndRefund](),

		UnsignedLaborReceipts: newYearEndList[YearEndLaborReceipt](),
	}
	var studio Studio
	var crews map[string]*payeeCrew
	var expenses []yearEndExpenseRow
	var receivables []Receivable
	var refunds []refundMove
	var open []OpenOverpayment
	err = s.Together(ctx,
		readInto(&open, func(ctx context.Context) ([]OpenOverpayment, error) { return s.openOverpayments(ctx, false) }),
		readInto(&studio, s.GetStudio),
		readInto(&crews, s.payeeCrewsByName),
		func(ctx context.Context) error { return s.addYearEndPayments(ctx, &check, start, end) },
		readInto(&expenses, func(ctx context.Context) ([]yearEndExpenseRow, error) { return s.yearEndExpenses(ctx, start, end) }),
		readInto(&receivables, func(ctx context.Context) ([]Receivable, error) { return s.listReceivables(ctx, everyRealCase, now) }),
		readInto(&refunds, func(ctx context.Context) ([]refundMove, error) {
			return s.refundMoves(ctx, start.Format(time.DateOnly), end.Format(time.DateOnly))
		}))
	if err != nil {
		return YearEndCheck{}, err
	}
	check.IssuesInvoices, check.HasTaxID = studio.IssuesInvoices, studio.TaxID != ""
	check.addExpenses(expenses, crews, start, end)
	check.addLaborReceipts(expenses, crews)
	check.addReceivables(receivables, end)
	check.addRefunds(refunds, open)
	for i := range check.Periods {
		check.Periods[i].EstimatedTax = check.Periods[i].SalesTax - check.Periods[i].RefundTax - check.Periods[i].InputTax
	}
	return check, nil
}

func yearEndPeriods(start, now time.Time) []YearEndPeriod {
	periods := []YearEndPeriod{}
	for month := start; month.Year() == start.Year() && !month.After(now); month = month.AddDate(0, 2, 0) {
		periods = append(periods, YearEndPeriod{
			Period: month.Format("2006-01"),
			From:   month.Format(time.DateOnly),
			To:     month.AddDate(0, 2, -1).Format(time.DateOnly),
		})
	}
	return periods
}

func (c *YearEndCheck) periodOn(day string) *YearEndPeriod {
	for i := range c.Periods {
		if day >= c.Periods[i].From && day <= c.Periods[i].To {
			return &c.Periods[i]
		}
	}
	return nil
}

func (s *Store) addYearEndPayments(ctx context.Context, check *YearEndCheck, start, end time.Time) error {
	return eachRow(ctx, s.db, "year end payments",
		`SELECT p.id, c.id, c.name, `+installmentLabel+`, p.paid_at, p.receipt_no, p.amount, p.invoice_not_needed
		 FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id JOIN `+realCases+` c ON c.id = m.case_id
		 WHERE p.paid_at >= ? AND p.paid_at < ?
		 ORDER BY p.paid_at, p.id`, []any{formatTime(start), formatTime(end)},
		func(row rowScanner) error {
			var payment YearEndPayment
			var paidAt sql.NullString
			var receiptNo string
			var invoiceNotNeeded bool
			if err := row.Scan(&payment.PaymentID, &payment.CaseID, &payment.CaseName, &payment.Name, &paidAt,
				&receiptNo, &payment.Amount, &invoiceNotNeeded); err != nil {
				return err
			}
			if paid := parseTime(paidAt); paid != nil {
				payment.PaidOn = paid.In(domain.Taipei).Format(time.DateOnly)
			}
			check.addPayment(payment, strings.TrimSpace(receiptNo), invoiceNotNeeded)
			return nil
		})
}

func (c *YearEndCheck) addPayment(payment YearEndPayment, receiptNo string, invoiceNotNeeded bool) {
	period := c.periodOn(payment.PaidOn)
	if receiptNo != "" {
		if period != nil {
			_, tax := domain.SplitTaxIncluded(payment.Amount)
			period.SalesCount++
			period.SalesAmount += payment.Amount
			period.SalesTax += tax
		}
		return
	}
	if invoiceNotNeeded {
		return
	}
	c.Uninvoiced.add(payment, payment.Amount)
	if period != nil {
		period.UninvoicedCount++
		period.UninvoicedAmount += payment.Amount
	}
}

func (s *Store) yearEndExpenses(ctx context.Context, start, end time.Time) ([]yearEndExpenseRow, error) {
	from, to := start.Format(time.DateOnly), end.Format(time.DateOnly)
	expenses := []yearEndExpenseRow{}
	err := eachRow(ctx, s.db, "year end expenses",
		`SELECT e.id, c.id, c.name, e.spent_on, e.payee, e.trade, e.amount, CASE WHEN e.paid = 1 THEN COALESCE(e.paid_on, '') ELSE '' END, e.invoice_no, e.reimbursable,
		   EXISTS (SELECT 1 FROM photos p WHERE p.expense_id = e.id), `+laborReceiptColumns("e.id")+`
		 FROM case_expenses e JOIN `+realCases+` c ON c.id = e.case_id
		 WHERE (e.spent_on >= ? AND e.spent_on < ?) OR (e.paid = 1 AND e.paid_on >= ? AND e.paid_on < ?)
		 ORDER BY e.spent_on, e.id`, []any{from, to, from, to},
		func(row rowScanner) error {
			var e yearEndExpenseRow
			if err := row.Scan(&e.ExpenseID, &e.CaseID, &e.CaseName, &e.SpentOn, &e.Payee, &e.Trade, &e.Amount,
				&e.paidOn, &e.invoiceNo, &e.advance, &e.hasPhoto, &e.receipt.ID, &e.receipt.Returned); err != nil {
				return err
			}
			e.invoiceNo = strings.TrimSpace(e.invoiceNo)
			expenses = append(expenses, e)
			return nil
		})
	return expenses, err
}

func (c *YearEndCheck) addExpenses(expenses []yearEndExpenseRow, crews map[string]*payeeCrew, start, end time.Time) {
	from, to := start.Format(time.DateOnly), end.Format(time.DateOnly)
	payees := map[string]*YearEndPayee{}
	invoicedPayees := map[string]bool{}
	order := []string{}
	for _, e := range expenses {
		_, isCrew := crews[e.Payee]
		spentInYear := e.SpentOn >= from && e.SpentOn < to
		if !e.hasPhoto {
			c.MissingReceipts.add(e.YearEndExpense, e.Amount)
		}
		if e.invoiceNo != "" {
			invoicedPayees[e.Payee] = true
			if period := c.periodOn(e.SpentOn); spentInYear && period != nil {
				_, tax := domain.SplitTaxIncluded(e.Amount)
				period.InputCount++
				period.InputTax += tax
			}
		} else if spentInYear && !isCrew && !e.advance {
			c.MissingInputInvoices.add(e.YearEndExpense, e.Amount)
		}
		if isCrew || e.advance || e.paidOn < from || e.paidOn >= to {
			continue
		}
		payee, ok := payees[e.Payee]
		if !ok {
			payee = &YearEndPayee{Payee: e.Payee}
			payees[e.Payee] = payee
			order = append(order, e.Payee)
		}
		payee.Count++
		payee.Paid += e.Amount
		if e.Amount >= PayeeLargePaymentThreshold {
			payee.LargeCount++
		}
	}
	sort.SliceStable(order, func(i, j int) bool {
		if payees[order[i]].Paid != payees[order[j]].Paid {
			return payees[order[i]].Paid > payees[order[j]].Paid
		}
		return order[i] < order[j]
	})
	for _, name := range order {
		if !invoicedPayees[name] {
			c.UnlistedPayees.add(*payees[name], payees[name].Paid)
		}
	}
}

func (c *YearEndCheck) addLaborReceipts(expenses []yearEndExpenseRow, crews map[string]*payeeCrew) {
	made := map[int64]*YearEndLaborReceipt{}
	order := []yearEndExpenseRow{}
	for _, e := range expenses {
		if e.receipt.ID == 0 || e.paidOn < c.From || e.paidOn > c.To {
			continue
		}
		receipt, known := made[e.receipt.ID]
		if !known {
			receipt = &YearEndLaborReceipt{ReceiptID: e.receipt.ID, Payee: e.Payee, PaidOn: e.paidOn}
			if crew, listed := crews[e.Payee]; listed {
				receipt.Payee = crew.name
			}
			made[e.receipt.ID] = receipt
			order = append(order, e)
		}
		receipt.Count++
		receipt.Amount += e.Amount
	}
	c.LaborReceiptsMade = len(made)
	sort.SliceStable(order, func(i, j int) bool { return order[i].paidOn < order[j].paidOn })
	for _, first := range order {
		if receipt := made[first.receipt.ID]; !first.receipt.Returned {
			c.UnsignedLaborReceipts.add(*receipt, receipt.Amount)
		}
	}
}

func (c *YearEndCheck) addReceivables(receivables []Receivable, end time.Time) {
	for _, r := range receivables {
		if !r.RequestedAt.Before(end) {
			continue
		}
		c.UnpaidRequests.add(YearEndRequest{
			MilestoneID: r.MilestoneID,
			CaseID:      r.CaseID,
			CaseName:    r.CaseName,
			Name:        r.Name,
			RequestedOn: r.RequestedAt.In(domain.Taipei).Format(time.DateOnly),
			DaysOverdue: r.DaysOverdue,
			Amount:      r.Amount,
		}, r.Amount)
	}
}

func (check *YearEndCheck) addRefunds(moves []refundMove, open []OpenOverpayment) {
	for _, m := range moves {
		check.Refunds.add(YearEndRefund{RefundID: m.id, CaseID: m.caseID, CaseName: m.caseName, RefundedOn: m.refundedOn, Method: m.method, Amount: m.amount}, m.amount)
		if period := check.periodOn(m.refundedOn); period != nil && m.invoiced {
			_, tax := domain.SplitTaxIncluded(m.amount)
			period.RefundCount++
			period.RefundAmount += m.amount
			period.RefundTax += tax
		}
	}
	for _, o := range open {
		check.OpenOverpayments.add(o, o.Amount)
	}
}
