package store

import (
	"context"
	"database/sql"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type ReportCollection struct {
	PaymentID   int64  `json:"paymentId,omitempty"`
	MilestoneID int64  `json:"milestoneId"`
	CaseID      int64  `json:"caseId"`
	CaseName    string `json:"caseName"`
	ClientName  string `json:"clientName"`
	Name        string `json:"name"`
	PaidOn      string `json:"paidOn"`
	PaidAmount  int64  `json:"paidAmount"`
	ReceiptNo   string `json:"receiptNo"`
	Advance     bool   `json:"advance"`

	Method       PaymentMethod `json:"method"`
	AccountLast5 string        `json:"accountLast5"`

	InvoiceNotNeeded bool `json:"invoiceNotNeeded"`

	RefundID int64 `json:"refundId,omitempty"`
}

func (c ReportCollection) Uninvoiced() bool {
	return strings.TrimSpace(c.ReceiptNo) == "" && !c.InvoiceNotNeeded
}

type ReportExpense struct {
	ExpenseID int64  `json:"expenseId"`
	CaseID    int64  `json:"caseId"`
	CaseName  string `json:"caseName"`
	SpentOn   string `json:"spentOn"`
	PaidOn    string `json:"paidOn"`
	Payee     string `json:"payee"`
	Trade     string `json:"trade"`
	Amount    int64  `json:"amount"`
	Paid      bool   `json:"paid"`
	Advance   bool   `json:"advance"`
}

type ReportPayeeTotal struct {
	Payee  string `json:"payee"`
	Trade  string `json:"trade"`
	Amount int64  `json:"amount"`
	Count  int    `json:"count"`
}

type ReportCaseCash struct {
	CaseID   int64  `json:"caseId"`
	CaseName string `json:"caseName"`
	Received int64  `json:"received"`
	Spent    int64  `json:"spent"`
	Net      int64  `json:"net"`
}

type MonthlyReport struct {
	Month          string                `json:"month"`
	From           string                `json:"from"`
	To             string                `json:"to"`
	AsOf           string                `json:"asOf"`
	Studio         Studio                `json:"studio"`
	Received       int64                 `json:"received"`
	Spent          int64                 `json:"spent"`
	Net            int64                 `json:"net"`
	Unpaid         int64                 `json:"unpaid"`
	Outstanding    int64                 `json:"outstanding"`
	Overdue        int64                 `json:"overdue"`
	RetentionDue   int64                 `json:"retentionDue"`
	AdvanceIn      int64                 `json:"advanceIn"`
	AdvanceOut     int64                 `json:"advanceOut"`
	Collections    []ReportCollection    `json:"collections"`
	Expenses       []ReportExpense       `json:"expenses"`
	UnpaidExpenses []ReportExpense       `json:"unpaidExpenses"`
	Payees         []ReportPayeeTotal    `json:"payees"`
	Cases          []ReportCaseCash      `json:"cases"`
	Receivables    []Receivable          `json:"receivables"`
	Retention      []RetentionReceivable `json:"retention"`

	ReceivedByMethod []MethodTotal `json:"receivedByMethod"`

	DepositsPaid     int64         `json:"depositsPaid"`
	DepositsRefunded int64         `json:"depositsRefunded"`
	DepositMoves     []DepositMove `json:"depositMoves"`

	UninvoicedCount int   `json:"uninvoicedCount"`
	UninvoicedTotal int64 `json:"uninvoicedTotal"`

	AcceptedCases []ReportAcceptedCase `json:"acceptedCases"`

	Refunded int64 `json:"refunded"`

	StudioCosts      []StudioCostPayment `json:"studioCosts"`
	StudioCostTotal  int64               `json:"studioCostTotal"`
	AfterStudioCosts int64               `json:"afterStudioCosts"`
}

func CurrentReportMonth(now time.Time) string {
	return now.In(domain.Taipei).Format("2006-01")
}

func (s *Store) MonthlyReport(ctx context.Context, month string) (MonthlyReport, error) {
	now := s.Now()
	if month == "" {
		month = CurrentReportMonth(now)
	}
	start, err := ParseLedgerMonth(month)
	if err != nil {
		return MonthlyReport{}, err
	}
	if month > CurrentReportMonth(now) {
		return MonthlyReport{}, fmt.Errorf("%w: month is in the future", ErrInvalid)
	}
	end := start.AddDate(0, 1, 0)
	asOf := end.Add(-time.Second)
	if now.Before(asOf) {
		asOf = now
	}
	report := MonthlyReport{
		Month: month,
		From:  start.Format(time.DateOnly),
		To:    end.AddDate(0, 0, -1).Format(time.DateOnly),
		AsOf:  asOf.In(domain.Taipei).Format(time.DateOnly),
	}
	var studioCosts plannedStudioCosts
	err = s.concurrentlyUpTo(ctx, maxReportReadsAtOnce,
		readInto(&report.AcceptedCases, func(ctx context.Context) ([]ReportAcceptedCase, error) {
			return s.reportAcceptedCases(ctx, start, end)
		}),
		readInto(&report.Collections, func(ctx context.Context) ([]ReportCollection, error) { return s.reportCollections(ctx, start, end) }),
		readInto(&report.Studio, s.GetStudio),
		readInto(&report.Expenses, func(ctx context.Context) ([]ReportExpense, error) { return s.reportPaidExpenses(ctx, start, end) }),
		readInto(&report.UnpaidExpenses, func(ctx context.Context) ([]ReportExpense, error) {
			return s.reportUnpaidExpenses(ctx, start, end, report.AsOf)
		}),
		func(ctx context.Context) (err error) {
			report.Receivables, err = s.receivablesAsOf(ctx, asOf)
			return err
		},
		func(ctx context.Context) (err error) {
			report.Retention, err = s.retentionDueAsOf(ctx, asOf)
			return err
		},
		func(ctx context.Context) (err error) {
			report.DepositMoves, err = s.listDepositMoves(ctx, report.From, end.Format(time.DateOnly))
			return err
		},
		readInto(&studioCosts, s.plannedStudioCosts),
	)
	if err != nil {
		return MonthlyReport{}, err
	}
	if report.StudioCosts, err = studioCosts.paidBetween(report.From, report.AsOf); err != nil {
		return MonthlyReport{}, err
	}
	report.summarize()
	return report, nil
}

func (r *MonthlyReport) summarize() {
	cases := map[int64]*ReportCaseCash{}
	caseOf := func(id int64, name string) *ReportCaseCash {
		if c, ok := cases[id]; ok {
			return c
		}
		c := &ReportCaseCash{CaseID: id, CaseName: name}
		cases[id] = c
		return c
	}
	methods := make([]PaymentMethod, len(r.Collections))
	amounts := make([]int64, len(r.Collections))
	for i, c := range r.Collections {
		methods[i], amounts[i] = c.Method, c.PaidAmount
		r.Received += c.PaidAmount
		if c.RefundID != 0 {
			r.Refunded -= c.PaidAmount
		}
		if c.Advance {
			r.AdvanceIn += c.PaidAmount
		}
		caseOf(c.CaseID, c.CaseName).Received += c.PaidAmount
		if c.Uninvoiced() {
			r.UninvoicedCount++
			r.UninvoicedTotal += c.PaidAmount
		}
	}
	payees := map[[2]string]*ReportPayeeTotal{}
	r.Payees = []ReportPayeeTotal{}
	for _, e := range r.UnpaidExpenses {
		r.Unpaid += e.Amount
	}
	for _, e := range r.Expenses {
		r.Spent += e.Amount
		if e.Advance {
			r.AdvanceOut += e.Amount
		}
		caseOf(e.CaseID, e.CaseName).Spent += e.Amount
		key := [2]string{e.Payee, e.Trade}
		if payees[key] == nil {
			payees[key] = &ReportPayeeTotal{Payee: e.Payee, Trade: e.Trade}
		}
		payees[key].Amount += e.Amount
		payees[key].Count++
	}
	r.Net = r.Received - r.Spent
	for _, payment := range r.StudioCosts {
		r.StudioCostTotal += payment.Amount
	}
	r.AfterStudioCosts = r.Net - r.StudioCostTotal
	for _, m := range r.DepositMoves {
		if m.Refund {
			r.DepositsRefunded += m.Amount
		} else {
			r.DepositsPaid += m.Amount
		}
	}
	r.ReceivedByMethod = totalsByMethod(methods, amounts)
	for _, p := range payees {
		r.Payees = append(r.Payees, *p)
	}
	sort.Slice(r.Payees, func(i, j int) bool {
		if r.Payees[i].Amount != r.Payees[j].Amount {
			return r.Payees[i].Amount > r.Payees[j].Amount
		}
		return r.Payees[i].Payee+r.Payees[i].Trade < r.Payees[j].Payee+r.Payees[j].Trade
	})
	r.Cases = []ReportCaseCash{}
	for _, c := range cases {
		c.Net = c.Received - c.Spent
		r.Cases = append(r.Cases, *c)
	}
	sort.Slice(r.Cases, func(i, j int) bool { return r.Cases[i].CaseID < r.Cases[j].CaseID })
	r.Outstanding, r.Overdue = receivableTotals(r.Receivables)
	for _, rec := range r.Retention {
		r.RetentionDue += rec.Amount
	}
}

func (s *Store) reportCollections(ctx context.Context, from, to time.Time) ([]ReportCollection, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT p.id, m.id, c.id, c.name, c.client_name, `+installmentLabel+`, p.paid_at, p.amount, p.receipt_no, m.kind = 'advance', p.method, p.account_last5, p.invoice_not_needed
		 FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id JOIN `+realCases+` c ON c.id = m.case_id
		 WHERE p.paid_at >= ? AND p.paid_at < ?
		 ORDER BY p.paid_at, p.id`, formatTime(from), formatTime(to))
	if err != nil {
		return nil, fmt.Errorf("list report collections: %w", err)
	}
	defer func() { _ = rows.Close() }()
	result := []ReportCollection{}
	for rows.Next() {
		var c ReportCollection
		var paidAt sql.NullString
		if err := rows.Scan(&c.PaymentID, &c.MilestoneID, &c.CaseID, &c.CaseName, &c.ClientName, &c.Name, &paidAt, &c.PaidAmount, &c.ReceiptNo, &c.Advance, &c.Method, &c.AccountLast5, &c.InvoiceNotNeeded); err != nil {
			return nil, fmt.Errorf("scan report collection: %w", err)
		}
		if paid := parseTime(paidAt); paid != nil {
			c.PaidOn = paid.In(domain.Taipei).Format(time.DateOnly)
		}
		result = append(result, c)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate report collections: %w", err)
	}
	refunds, err := s.refundMoves(ctx, from.Format(time.DateOnly), to.Format(time.DateOnly))
	if err != nil {
		return nil, err
	}
	for _, m := range refunds {
		result = append(result, ReportCollection{
			CaseID: m.caseID, CaseName: m.caseName, ClientName: m.clientName, Name: ClientRefundItem, PaidOn: m.refundedOn,
			PaidAmount: -m.amount, Method: m.method, InvoiceNotNeeded: true, RefundID: m.id,
		})
	}
	sort.SliceStable(result, func(i, j int) bool { return result[i].PaidOn < result[j].PaidOn })
	return result, nil
}

func (s *Store) reportPaidExpenses(ctx context.Context, from, to time.Time) ([]ReportExpense, error) {
	return s.queryReportExpenses(ctx,
		`WHERE e.paid = 1 AND e.paid_on >= ? AND e.paid_on < ?
		 ORDER BY e.paid_on, e.spent_on, e.id`, from.Format(time.DateOnly), to.Format(time.DateOnly))
}

func (s *Store) reportUnpaidExpenses(ctx context.Context, from, to time.Time, asOf string) ([]ReportExpense, error) {
	return s.queryReportExpenses(ctx,
		`WHERE e.spent_on >= ? AND e.spent_on < ? AND (e.paid = 0 OR e.paid_on IS NULL OR e.paid_on > ?)
		 ORDER BY e.spent_on, e.id`, from.Format(time.DateOnly), to.Format(time.DateOnly), asOf)
}

func (s *Store) queryReportExpenses(ctx context.Context, filter string, args ...any) ([]ReportExpense, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT e.id, c.id, c.name, e.spent_on, COALESCE(e.paid_on, ''), e.payee, e.trade, e.amount, e.paid, e.reimbursable
		 FROM case_expenses e JOIN `+realCases+` c ON c.id = e.case_id `+filter, args...)
	if err != nil {
		return nil, fmt.Errorf("list report expenses: %w", err)
	}
	defer func() { _ = rows.Close() }()
	result := []ReportExpense{}
	for rows.Next() {
		var e ReportExpense
		var paid int64
		if err := rows.Scan(&e.ExpenseID, &e.CaseID, &e.CaseName, &e.SpentOn, &e.PaidOn, &e.Payee, &e.Trade, &e.Amount, &paid, &e.Advance); err != nil {
			return nil, fmt.Errorf("scan report expense: %w", err)
		}
		e.Paid = paid == 1
		result = append(result, e)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate report expenses: %w", err)
	}
	return result, nil
}

func (s *Store) receivablesAsOf(ctx context.Context, asOf time.Time) ([]Receivable, error) {
	cutoff := formatTime(asOf)
	rows, err := s.db.QueryContext(ctx,
		`SELECT m.id, c.id, c.name, c.archived_at IS NOT NULL, `+installmentLabel+`, m.amount,
		   COALESCE((SELECT SUM(p.amount) FROM milestone_payments p WHERE p.milestone_id = m.id AND p.paid_at <= ?), 0), m.requested_at, m.due_on, m.kind
		 FROM payment_milestones m JOIN `+realCases+` c ON c.id = m.case_id
		 WHERE m.requested_at IS NOT NULL AND m.requested_at <= ?
		   AND (m.paid_at IS NULL OR m.paid_at > ?)
		 ORDER BY m.requested_at, m.id`, cutoff, cutoff, cutoff)
	if err != nil {
		return nil, fmt.Errorf("list receivables as of: %w", err)
	}
	defer func() { _ = rows.Close() }()
	result := []Receivable{}
	for rows.Next() {
		var r Receivable
		var requestedAt sql.NullString
		var agreedDueOn string
		if err := rows.Scan(&r.MilestoneID, &r.CaseID, &r.CaseName, &r.CaseArchived, &r.Name, &r.Amount, &r.PaidAmount, &requestedAt, &agreedDueOn, &r.Kind); err != nil {
			return nil, fmt.Errorf("scan receivable as of: %w", err)
		}
		requested := parseTime(requestedAt)
		if requested == nil || r.PaidAmount >= r.Amount {
			continue
		}
		r.Amount -= r.PaidAmount
		r.RequestedAt = *requested
		r.DaysOutstanding = int(asOf.Sub(*requested).Hours() / 24)
		r.Status = domain.StatusOfMilestone(requested, nil, r.PaidAmount, agreedDueOn, asOf)
		result = append(result, r)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate receivables as of: %w", err)
	}
	return result, nil
}

func (s *Store) retentionDueAsOf(ctx context.Context, asOf time.Time) ([]RetentionReceivable, error) {
	cutoff := formatTime(asOf)
	rows, err := s.db.QueryContext(ctx,
		`SELECT m.id, c.id, c.name, `+installmentLabel+`, m.amount, m.retention_months, c.accepted_at
		 FROM payment_milestones m JOIN `+realCases+` c ON c.id = m.case_id
		 WHERE c.archived_at IS NULL AND c.accepted_at IS NOT NULL AND m.kind = ? AND m.retention_months > 0
		   AND (m.requested_at IS NULL OR m.requested_at > ?) AND (m.paid_at IS NULL OR m.paid_at > ?)
		 ORDER BY c.accepted_at, m.position, m.id`, MilestoneConstruction, cutoff, cutoff)
	if err != nil {
		return nil, fmt.Errorf("list retention due as of: %w", err)
	}
	defer func() { _ = rows.Close() }()
	result := []RetentionReceivable{}
	for rows.Next() {
		var r RetentionReceivable
		var acceptedAt sql.NullString
		if err := rows.Scan(&r.MilestoneID, &r.CaseID, &r.CaseName, &r.Name, &r.Amount, &r.RetentionMonths, &acceptedAt); err != nil {
			return nil, fmt.Errorf("scan retention due as of: %w", err)
		}
		accepted := parseTime(acceptedAt)
		if accepted == nil || !domain.RetentionIsDue(*accepted, r.RetentionMonths, asOf) {
			continue
		}
		r.DueOn = domain.RetentionDueOn(*accepted, r.RetentionMonths).Format(time.DateOnly)
		result = append(result, r)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate retention due as of: %w", err)
	}
	return result, nil
}
