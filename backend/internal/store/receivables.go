package store

import (
	"context"
	"database/sql"
	"fmt"
	"sort"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type Receivable struct {
	MilestoneID     int64                `json:"milestoneId"`
	CaseID          int64                `json:"caseId"`
	CaseName        string               `json:"caseName"`
	CaseArchived    bool                 `json:"caseArchived,omitempty"`
	Name            string               `json:"name"`
	Amount          int64                `json:"amount"`
	PaidAmount      int64                `json:"paidAmount"`
	RequestedAt     time.Time            `json:"requestedAt"`
	DaysOutstanding int                  `json:"daysOutstanding"`
	Status          domain.PaymentStatus `json:"status"`
	Kind            MilestoneKind        `json:"kind"`

	ClientName       string     `json:"clientName"`
	DueOn            string     `json:"dueOn"`
	DaysOverdue      int        `json:"daysOverdue"`
	TransferReported bool       `json:"transferReported"`
	ReportedAmount   int64      `json:"reportedAmount"`
	LastRemindedAt   *time.Time `json:"lastRemindedAt"`
	RemindCount      int        `json:"remindCount"`
	ShareToken       string     `json:"shareToken"`
	LastOpenedAt     *time.Time `json:"lastOpenedAt"`

	transferBatch int64
}

const awaitingClientPayment = `m.requested_at IS NOT NULL AND m.paid_at IS NULL`

func receivableTotals(receivables []Receivable) (outstanding, overdue int64) {
	for _, r := range receivables {
		outstanding += r.Amount
		if r.Status == domain.PaymentOverdue {
			overdue += r.Amount
		}
	}
	return outstanding, overdue
}

type RetentionReceivable struct {
	MilestoneID     int64  `json:"milestoneId"`
	CaseID          int64  `json:"caseId"`
	CaseName        string `json:"caseName"`
	Name            string `json:"name"`
	Amount          int64  `json:"amount"`
	RetentionMonths int    `json:"retentionMonths"`
	DueOn           string `json:"dueOn"`
	ClientName      string `json:"clientName,omitempty"`
}

type Collection struct {
	PaymentID   int64         `json:"paymentId,omitempty"`
	MilestoneID int64         `json:"milestoneId"`
	CaseID      int64         `json:"caseId"`
	CaseName    string        `json:"caseName"`
	Name        string        `json:"name"`
	PaidAmount  int64         `json:"paidAmount"`
	PaidAt      time.Time     `json:"paidAt"`
	Kind        MilestoneKind `json:"kind"`
	Method      PaymentMethod `json:"method"`
	RefundID    int64         `json:"refundId,omitempty"`
}

type AdvanceDue struct {
	CaseID   int64  `json:"caseId"`
	CaseName string `json:"caseName"`
	Count    int    `json:"count"`
	Amount   int64  `json:"amount"`
}

type UnbilledCase struct {
	CaseID   int64  `json:"caseId"`
	CaseName string `json:"caseName"`
	Amount   int64  `json:"amount"`
}

type Payable struct {
	ExpenseID int64  `json:"expenseId"`
	CaseID    int64  `json:"caseId"`
	CaseName  string `json:"caseName"`
	Payee     string `json:"payee"`
	Trade     string `json:"trade"`
	Amount    int64  `json:"amount"`
	SpentOn   string `json:"spentOn"`
	PaidOn    string `json:"paidOn"`
	Note      string `json:"note"`

	CaseArchived bool `json:"caseArchived,omitempty"`

	ExpectedPayOn string `json:"expectedPayOn"`

	ClaimRecordedOn string `json:"claimRecordedOn,omitempty"`
	DueOn           string `json:"dueOn,omitempty"`

	LaborReceipt *LaborReceiptMark `json:"laborReceipt,omitempty"`
	MayWithhold  bool              `json:"mayWithhold,omitempty"`
	SameDay      *SameDayPayments  `json:"sameDay,omitempty"`
	Person       *PayablePerson    `json:"person,omitempty"`
}

type PayablePerson struct {
	Key  string `json:"key"`
	Name string `json:"name"`
	PayeeDoubts
}

const recentPaidDays = 30

const crewClaimPayDueDays = 7

type CaseMargin struct {
	CaseID        int64  `json:"caseId"`
	CaseName      string `json:"caseName"`
	ContractTotal int64  `json:"contractTotal"`
	ContractTax   int64  `json:"contractTax"`
	ExpenseTotal  int64  `json:"expenseTotal"`
	EstimatedCost int64  `json:"estimatedCost"`
	ExpectedCost  int64  `json:"expectedCost"`
	UnknownTrades int    `json:"unknownTrades"`
	Completed     bool   `json:"completed"`
	AtMost        bool   `json:"atMost"`

	MaterialTrades   []string `json:"materialTrades"`
	MissingCostItems int      `json:"missingCostItems"`

	FinishedCost     int64    `json:"finishedCost,omitempty"`
	UnrecordedTrades []string `json:"unrecordedTrades,omitempty"`
}

type MonthMoney struct {
	Month    string `json:"month"`
	Received int64  `json:"received"`
	Spent    int64  `json:"spent"`
}

const moneyTrendMonths = 6

type ReceivablesOverview struct {
	Month              string         `json:"month"`
	Months             []MonthMoney   `json:"months"`
	CollectedThisMonth int64          `json:"collectedThisMonth"`
	CollectedLastMonth int64          `json:"collectedLastMonth"`
	Outstanding        int64          `json:"outstanding"`
	Overdue            int64          `json:"overdue"`
	Unbilled           int64          `json:"unbilled"`
	UnbilledCases      []UnbilledCase `json:"unbilledCases"`
	SpentThisMonth     int64          `json:"spentThisMonth"`
	SpentLastMonth     int64          `json:"spentLastMonth"`
	Payables           []Payable      `json:"payables"`
	Margins            []CaseMargin   `json:"margins"`
	Receivables        []Receivable   `json:"receivables"`
	Collections        []Collection   `json:"collections"`

	CollectedByMethod []MethodTotal `json:"collectedByMethod"`

	RetentionDue []RetentionReceivable `json:"retentionDue"`
	RecentlyPaid []Payable             `json:"recentlyPaid"`

	UnbilledAdvances []AdvanceDue `json:"unbilledAdvances"`

	BillingReady []BillingReadyMilestone `json:"billingReady"`

	DepositsOutstanding int64        `json:"depositsOutstanding"`
	Deposits            []DepositDue `json:"deposits"`

	PayoutsLeft   int                `json:"payoutsLeft,omitempty"`
	PendingClaims []PendingCrewClaim `json:"pendingClaims,omitempty"`
}

func (s *Store) ReceivablesOverview(ctx context.Context) (ReceivablesOverview, error) {
	now := s.Now()
	today := now.In(domain.Taipei)
	thisMonth := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, time.UTC)
	overview := ReceivablesOverview{Month: thisMonth.Format("2006-01")}
	nextMonth := thisMonth.AddDate(0, 1, 0)
	var active []activeCaseMoney
	var billed map[int64]int64
	var profits map[int64]*CaseProfitReport
	var uninvoiced []domain.UninvoicedPayment
	var book domain.PayeeBook
	err := s.Together(ctx,
		func(ctx context.Context) (err error) {
			if overview.Receivables, err = s.listReceivablesWithArchived(ctx, now); err != nil {
				return err
			}
			return s.attachReceivableLinks(ctx, overview.Receivables)
		},
		readInto(&overview.Collections, func(ctx context.Context) ([]Collection, error) {
			return s.listCollections(ctx, thisMonth, nextMonth)
		}),
		readInto(&overview.Months, func(ctx context.Context) ([]MonthMoney, error) {
			return s.moneyByMonth(ctx, thisMonth.AddDate(0, 1-moneyTrendMonths, 0), moneyTrendMonths)
		}),
		readInto(&active, s.listActiveCaseMoney),
		readInto(&overview.RetentionDue, func(ctx context.Context) ([]RetentionReceivable, error) {
			return s.listRetentionDue(ctx, everyRealCase, now)
		}),
		readInto(&billed, s.billedByCase),
		readInto(&profits, func(ctx context.Context) (map[int64]*CaseProfitReport, error) {
			return s.caseProfits(ctx, `NOT c.is_sample AND c.archived_at IS NULL`)
		}),
		readInto(&overview.Payables, s.listPayables),
		readInto(&uninvoiced, s.uninvoicedPayments),
		readInto(&book, s.crewPayeeBook),
		readInto(&overview.PayoutsLeft, s.countPayoutsLeft),
		readInto(&overview.PendingClaims, s.pendingCrewClaims),
		readInto(&overview.RecentlyPaid, func(ctx context.Context) ([]Payable, error) {
			return s.listRecentlyPaid(ctx, now, nil)
		}),
		readInto(&overview.UnbilledAdvances, s.listUnbilledAdvances),
		readInto(&overview.BillingReady, s.listBillingReady),
		readInto(&overview.Deposits, func(ctx context.Context) ([]DepositDue, error) {
			return s.listDepositsDue(ctx, false)
		}),
	)
	if err != nil {
		return ReceivablesOverview{}, err
	}
	markSameDay(overview.Payables, reachedSameDay(uninvoiced, book, s.today()))
	namePersons(overview.Payables, book)
	namePersons(overview.RecentlyPaid, book)
	nameClaimants(overview.PendingClaims, book)
	overview.UnbilledCases = unbilledCases(active, billed)
	overview.Margins = caseMargins(active, profits)
	overview.summarize()
	return overview, nil
}

func (o *ReceivablesOverview) summarize() {
	thisMonth, lastMonth := o.Months[len(o.Months)-1], o.Months[len(o.Months)-2]
	o.SpentThisMonth, o.SpentLastMonth, o.CollectedLastMonth = thisMonth.Spent, lastMonth.Spent, lastMonth.Received
	o.Outstanding, o.Overdue = receivableTotals(o.Receivables)
	for _, c := range o.UnbilledCases {
		o.Unbilled += c.Amount
	}
	methods := make([]PaymentMethod, len(o.Collections))
	amounts := make([]int64, len(o.Collections))
	for i, c := range o.Collections {
		o.CollectedThisMonth += c.PaidAmount
		methods[i], amounts[i] = c.Method, c.PaidAmount
	}
	o.CollectedByMethod = totalsByMethod(methods, amounts)
	for _, d := range o.Deposits {
		o.DepositsOutstanding += d.Amount
	}
}

func (s *Store) listReceivables(ctx context.Context, scope caseScope, now time.Time) ([]Receivable, error) {
	return s.queryReceivables(ctx, scope, `c.archived_at IS NULL`, now)
}

func (s *Store) listReceivablesWithArchived(ctx context.Context, now time.Time) ([]Receivable, error) {
	return s.queryReceivables(ctx, everyRealCase, `TRUE`, now)
}

func (s *Store) queryReceivables(ctx context.Context, scope caseScope, condition string, now time.Time) ([]Receivable, error) {
	filter, args := scope.filter("c.id")
	rows, err := s.db.QueryContext(ctx,
		`SELECT m.id, c.id, c.name, c.archived_at IS NOT NULL, `+installmentLabel+`, m.amount - m.paid_amount, m.paid_amount, m.requested_at, m.due_on, m.kind,
		   c.client_name, m.last_reminded_at, m.remind_count,
		   EXISTS (SELECT 1 FROM payment_transfer_reports r WHERE r.milestone_id = m.id AND r.resolution = ''),
		   COALESCE((SELECT SUM(r.amount) FROM payment_transfer_reports r WHERE r.milestone_id = m.id AND r.resolution = ''), 0),
		   COALESCE((SELECT MIN(r.batch_id) FROM payment_transfer_reports r WHERE r.milestone_id = m.id AND r.resolution = ''), 0)
		 FROM payment_milestones m JOIN cases c ON c.id = m.case_id
		 WHERE `+condition+` AND `+awaitingClientPayment+` AND `+filter+`
		 ORDER BY m.requested_at, m.id`, args...)
	if err != nil {
		return nil, fmt.Errorf("list receivables: %w", err)
	}
	defer func() { _ = rows.Close() }()
	result := []Receivable{}
	for rows.Next() {
		var r Receivable
		var requestedAt, remindedAt sql.NullString
		var agreedDueOn string
		if err := rows.Scan(&r.MilestoneID, &r.CaseID, &r.CaseName, &r.CaseArchived, &r.Name, &r.Amount, &r.PaidAmount, &requestedAt, &agreedDueOn, &r.Kind,
			&r.ClientName, &remindedAt, &r.RemindCount, &r.TransferReported, &r.ReportedAmount, &r.transferBatch); err != nil {
			return nil, fmt.Errorf("scan receivable: %w", err)
		}
		requested := parseTime(requestedAt)
		if requested == nil {
			continue
		}
		r.RequestedAt = *requested
		r.DaysOutstanding = int(now.Sub(*requested).Hours() / 24)
		r.Status = domain.StatusOfMilestone(requested, nil, r.PaidAmount, agreedDueOn, now)
		deadline := domain.PaymentDeadline(*requested, agreedDueOn)
		r.DueOn = deadline.Format(time.DateOnly)
		r.DaysOverdue = domain.PaymentDaysOverdue(deadline, now)
		r.LastRemindedAt = parseTime(remindedAt)
		result = append(result, r)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate receivables: %w", err)
	}
	return result, nil
}

func (s *Store) attachReceivableLinks(ctx context.Context, receivables []Receivable) error {
	if len(receivables) == 0 {
		return nil
	}
	byMilestone := make(map[int64]*Receivable, len(receivables))
	ids := make([]int64, len(receivables))
	for i := range receivables {
		ids[i] = receivables[i].MilestoneID
		byMilestone[ids[i]] = &receivables[i]
	}
	return eachRow(ctx, s.db, "receivable links",
		`SELECT target_id, token, last_opened_at FROM share_links WHERE kind = ? AND target_id = ANY(?::bigint[]) AND revoked_at IS NULL ORDER BY created_at`,
		[]any{SharePayment, ids},
		func(row rowScanner) error {
			var milestoneID int64
			var token string
			var openedAt sql.NullString
			if err := row.Scan(&milestoneID, &token, &openedAt); err != nil {
				return err
			}
			receivable := byMilestone[milestoneID]
			receivable.ShareToken, receivable.LastOpenedAt = token, parseTime(openedAt)
			return nil
		})
}

func (s *Store) listRetentionDue(ctx context.Context, scope caseScope, now time.Time) ([]RetentionReceivable, error) {
	pending, err := s.listPendingRetention(ctx, scope)
	if err != nil {
		return nil, err
	}
	today := now.In(domain.Taipei).Format(time.DateOnly)
	result := []RetentionReceivable{}
	for _, r := range pending {
		if r.DueOn <= today {
			result = append(result, r)
		}
	}
	return result, nil
}

func (s *Store) listPendingRetention(ctx context.Context, scope caseScope) ([]RetentionReceivable, error) {
	filter, args := scope.filter("c.id")
	rows, err := s.db.QueryContext(ctx,
		`SELECT m.id, c.id, c.name, `+installmentLabel+`, m.amount, m.retention_months, c.client_name, c.accepted_at
		 FROM payment_milestones m JOIN cases c ON c.id = m.case_id
		 WHERE c.archived_at IS NULL AND c.accepted_at IS NOT NULL AND m.kind = ? AND m.retention_months > 0
		   AND m.requested_at IS NULL AND m.paid_at IS NULL AND `+filter+`
		 ORDER BY c.accepted_at, m.position, m.id`, append([]any{MilestoneConstruction}, args...)...)
	if err != nil {
		return nil, fmt.Errorf("list retention due: %w", err)
	}
	defer func() { _ = rows.Close() }()
	result := []RetentionReceivable{}
	for rows.Next() {
		var r RetentionReceivable
		var acceptedAt sql.NullString
		if err := rows.Scan(&r.MilestoneID, &r.CaseID, &r.CaseName, &r.Name, &r.Amount, &r.RetentionMonths, &r.ClientName, &acceptedAt); err != nil {
			return nil, fmt.Errorf("scan retention due: %w", err)
		}
		accepted := parseTime(acceptedAt)
		if accepted == nil {
			continue
		}
		r.DueOn = domain.RetentionDueOn(*accepted, r.RetentionMonths).Format(time.DateOnly)
		result = append(result, r)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate retention due: %w", err)
	}
	return result, nil
}

func (s *Store) listCollections(ctx context.Context, from, to time.Time) ([]Collection, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT p.id, m.id, c.id, c.name, `+installmentLabel+`, p.amount, p.paid_at, m.kind, p.method
		 FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id JOIN `+realCases+` c ON c.id = m.case_id
		 WHERE p.paid_at >= ? AND p.paid_at < ?
		 ORDER BY p.paid_at DESC, p.id DESC`, formatTime(from), formatTime(to))
	if err != nil {
		return nil, fmt.Errorf("list collections: %w", err)
	}
	defer func() { _ = rows.Close() }()
	result := []Collection{}
	for rows.Next() {
		var c Collection
		var paidAt sql.NullString
		if err := rows.Scan(&c.PaymentID, &c.MilestoneID, &c.CaseID, &c.CaseName, &c.Name, &c.PaidAmount, &paidAt, &c.Kind, &c.Method); err != nil {
			return nil, fmt.Errorf("scan collection: %w", err)
		}
		if paid := parseTime(paidAt); paid != nil {
			c.PaidAt = *paid
		}
		result = append(result, c)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate collections: %w", err)
	}
	refunds, err := s.refundMoves(ctx, from.Format(time.DateOnly), to.Format(time.DateOnly))
	if err != nil {
		return nil, err
	}
	for _, m := range refunds {
		result = append(result, refundCollection(m))
	}
	sort.SliceStable(result, func(i, j int) bool { return result[i].PaidAt.After(result[j].PaidAt) })
	return result, nil
}

func refundCollection(m refundMove) Collection {
	refundedOn, _ := time.ParseInLocation(time.DateOnly, m.refundedOn, domain.Taipei)
	return Collection{CaseID: m.caseID, CaseName: m.caseName, Name: ClientRefundItem, PaidAmount: -m.amount, PaidAt: refundedOn, Method: m.method, RefundID: m.id}
}

func (s *Store) moneyByMonth(ctx context.Context, first time.Time, count int) ([]MonthMoney, error) {
	months := make([]MonthMoney, count)
	index := make(map[string]int, count)
	for i := range months {
		months[i].Month = first.AddDate(0, i, 0).Format("2006-01")
		index[months[i].Month] = i
	}
	end := first.AddDate(0, count, 0)
	from, to := first.Format(time.DateOnly), end.Format(time.DateOnly)
	err := eachRow(ctx, s.db, "money by month",
		`SELECT month, SUM(received)::bigint, SUM(spent)::bigint FROM (
		   SELECT to_char(paid_at::timestamptz AT TIME ZONE 'Asia/Taipei', 'YYYY-MM') AS month, amount AS received, 0 AS spent
		     FROM milestone_payments WHERE paid_at >= ? AND paid_at < ?
		       AND milestone_id NOT IN (SELECT id FROM payment_milestones WHERE case_id = `+sampleCaseID+`)
		   UNION ALL SELECT LEFT(refunded_on, 7), -amount, 0 FROM client_refunds WHERE refunded_on >= ? AND refunded_on < ? AND `+notOfSample("case_id")+`
		   UNION ALL SELECT LEFT(paid_on, 7), 0, amount FROM case_expenses WHERE paid = 1 AND paid_on >= ? AND paid_on < ? AND `+notOfSample("case_id")+`
		 ) moves GROUP BY month`, []any{formatTime(first), formatTime(end), from, to, from, to},
		func(row rowScanner) error {
			var m MonthMoney
			if err := row.Scan(&m.Month, &m.Received, &m.Spent); err != nil {
				return err
			}
			if i, ok := index[m.Month]; ok {
				months[i] = m
			}
			return nil
		})
	return months, err
}

func (s *Store) listPayables(ctx context.Context) ([]Payable, error) {
	return s.unpaidExpenses(ctx, `NOT c.is_sample`)
}

func (s *Store) unpaidExpenses(ctx context.Context, where string, args ...any) ([]Payable, error) {
	return s.queryPayables(ctx,
		`SELECT e.id, c.id, c.name, c.archived_at IS NOT NULL, e.payee, e.trade, e.amount, e.spent_on, '', e.note, COALESCE(e.expected_pay_on, ''), COALESCE(k.resolved_at, ''), e.invoice_no, 0, FALSE
		 FROM case_expenses e JOIN cases c ON c.id = e.case_id
		 LEFT JOIN crew_claims k ON k.expense_id = e.id
		 WHERE e.paid = 0 AND `+where+`
		 ORDER BY e.spent_on, e.id`, args...)
}

func (s *Store) ListDuePayables(ctx context.Context) ([]Payable, error) {
	today := s.Now().In(domain.Taipei).Format(time.DateOnly)
	payables, err := s.listPayables(ctx)
	if err != nil {
		return nil, err
	}
	due := []Payable{}
	for _, p := range payables {
		if p.DueOn != "" && p.DueOn <= today {
			due = append(due, p)
		}
	}
	sort.SliceStable(due, func(i, j int) bool { return due[i].DueOn < due[j].DueOn })
	return due, nil
}

func (s *Store) listRecentlyPaid(ctx context.Context, now time.Time, payees []string) ([]Payable, error) {
	since := now.In(domain.Taipei).AddDate(0, 0, -recentPaidDays).Format(time.DateOnly)
	return s.queryPayables(ctx,
		`SELECT e.id, c.id, c.name, c.archived_at IS NOT NULL, e.payee, e.trade, e.amount, e.spent_on, e.paid_on, e.note, '', '', e.invoice_no, `+laborReceiptColumns("e.id")+`
		 FROM case_expenses e JOIN `+realCases+` c ON c.id = e.case_id
		 WHERE e.paid = 1 AND e.paid_on >= ? AND (? OR e.payee = ANY(?::text[]))
		 ORDER BY e.paid_on DESC, e.payee, e.spent_on, e.id`, since, payees == nil, append([]string{}, payees...))
}

func (s *Store) queryPayables(ctx context.Context, query string, args ...any) ([]Payable, error) {
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("list payables: %w", err)
	}
	defer func() { _ = rows.Close() }()
	payables := []Payable{}
	for rows.Next() {
		var p Payable
		var claimRecordedAt, invoiceNo string
		var receipt LaborReceiptMark
		if err := rows.Scan(&p.ExpenseID, &p.CaseID, &p.CaseName, &p.CaseArchived, &p.Payee, &p.Trade, &p.Amount, &p.SpentOn, &p.PaidOn, &p.Note, &p.ExpectedPayOn, &claimRecordedAt, &invoiceNo, &receipt.ID, &receipt.Returned); err != nil {
			return nil, fmt.Errorf("scan payable: %w", err)
		}
		p.setDueOn(claimRecordedAt)
		p.LaborReceipt = receipt.of(p.Payee, invoiceNo, p.PaidOn != "")
		p.MayWithhold = p.PaidOn == "" && paidWithoutInvoice(p.Payee, invoiceNo)
		payables = append(payables, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate payables: %w", err)
	}
	return payables, nil
}

func namePersons(payables []Payable, book domain.PayeeBook) {
	items := map[string][]Payable{}
	for _, payable := range payables {
		key := payable.personKey(book)
		items[key] = append(items[key], payable)
	}
	persons := map[string]*PayablePerson{}
	for key, own := range items {
		name, _ := personOf(book, own[0].Payee)
		persons[key] = &PayablePerson{Key: key, Name: name, PayeeDoubts: payeeDoubts(book, own[0].Payee, own)}
	}
	for i := range payables {
		payables[i].Person = persons[payables[i].personKey(book)]
	}
}

func (p *Payable) setDueOn(claimRecordedAt string) {
	if p.PaidOn == "" {
		p.ClaimRecordedOn, p.DueOn = unpaidDueOn(p.ExpectedPayOn, claimRecordedAt)
	}
}

func unpaidDueOn(expectedPayOn, claimRecordedAt string) (recordedOn, dueOn string) {
	if recordedAt, err := time.Parse(time.RFC3339, claimRecordedAt); err == nil {
		taipei := recordedAt.In(domain.Taipei)
		recordedOn = taipei.Format(time.DateOnly)
		dueOn = taipei.AddDate(0, 0, crewClaimPayDueDays).Format(time.DateOnly)
	}
	if expectedPayOn != "" {
		dueOn = expectedPayOn
	}
	return recordedOn, dueOn
}

type activeCaseMoney struct {
	caseID        int64
	caseName      string
	completed     bool
	contractTotal int64
	contractTax   int64
	expenseTotal  int64
}

const caseMoneyColumns = `
	COALESCE((SELECT total FROM quotes q WHERE q.case_id = c.id AND q.status = '` + string(QuoteConfirmed) + `' ORDER BY q.version DESC LIMIT 1), 0) +
	COALESCE((SELECT SUM(total) FROM change_orders o WHERE o.case_id = c.id AND o.status = '` + string(ChangeOrderApproved) + `'), 0),
	COALESCE((SELECT tax FROM quotes q WHERE q.case_id = c.id AND q.status = '` + string(QuoteConfirmed) + `' ORDER BY q.version DESC LIMIT 1), 0) +
	COALESCE((SELECT SUM(tax) FROM change_orders o WHERE o.case_id = c.id AND o.status = '` + string(ChangeOrderApproved) + `'), 0),
	COALESCE((SELECT SUM(amount) FROM case_expenses e WHERE e.case_id = c.id AND NOT e.reimbursable), 0)`

func (s *Store) listActiveCaseMoney(ctx context.Context) ([]activeCaseMoney, error) {
	cases := []activeCaseMoney{}
	err := eachRow(ctx, s.db, "active case money",
		`SELECT c.id, c.name, c.accepted_at IS NOT NULL,`+caseMoneyColumns+`
		 FROM `+realCases+` c WHERE c.archived_at IS NULL ORDER BY c.updated_at DESC, c.id DESC`, nil,
		func(row rowScanner) error {
			var c activeCaseMoney
			if err := row.Scan(&c.caseID, &c.caseName, &c.completed, &c.contractTotal, &c.contractTax, &c.expenseTotal); err != nil {
				return err
			}
			cases = append(cases, c)
			return nil
		})
	return cases, err
}

func caseMargins(cases []activeCaseMoney, profits map[int64]*CaseProfitReport) []CaseMargin {
	margins := []CaseMargin{}
	for _, c := range cases {
		if c.expenseTotal <= 0 {
			continue
		}
		margin := CaseMargin{
			CaseID: c.caseID, CaseName: c.caseName, ContractTotal: c.contractTotal, ContractTax: c.contractTax, ExpenseTotal: c.expenseTotal, Completed: c.completed, MaterialTrades: []string{},
		}
		if profit := profits[c.caseID]; profit != nil {
			margin.EstimatedCost, margin.MissingCostItems = profit.EstimatedCost()
			margin.ExpectedCost, margin.UnknownTrades = profit.Cost, len(profit.UnknownTrades)
			margin.FinishedCost, margin.UnrecordedTrades = profit.FinishedCost, profit.UnrecordedTrades
			margin.AtMost, margin.MaterialTrades = profit.AtMost, profit.TradesWithoutMaterials()
		}
		margins = append(margins, margin)
	}
	return margins
}

func unbilledCases(cases []activeCaseMoney, billed map[int64]int64) []UnbilledCase {
	unbilled := []UnbilledCase{}
	for _, c := range cases {
		if remaining := c.contractTotal - billed[c.caseID]; remaining > 0 {
			unbilled = append(unbilled, UnbilledCase{CaseID: c.caseID, CaseName: c.caseName, Amount: remaining})
		}
	}
	return unbilled
}

func (s *Store) billedByCase(ctx context.Context) (map[int64]int64, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT case_id, SUM(amount)::bigint FROM (
		   SELECT case_id, CASE WHEN paid_at IS NOT NULL THEN paid_amount + waived_amount ELSE amount END AS amount
		     FROM payment_milestones WHERE kind = 'construction' AND (requested_at IS NOT NULL OR paid_at IS NOT NULL)
		   UNION ALL SELECT case_id, -amount FROM client_refunds
		 ) billed GROUP BY case_id`)
	if err != nil {
		return nil, fmt.Errorf("sum billed: %w", err)
	}
	defer func() { _ = rows.Close() }()
	billed := map[int64]int64{}
	for rows.Next() {
		var caseID, amount int64
		if err := rows.Scan(&caseID, &amount); err != nil {
			return nil, fmt.Errorf("scan billed: %w", err)
		}
		billed[caseID] = amount
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate billed: %w", err)
	}
	return billed, nil
}

func (s *Store) listUnbilledAdvances(ctx context.Context) ([]AdvanceDue, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT c.id, c.name, COUNT(*), SUM(e.amount)
		 FROM case_expenses e JOIN `+realCases+` c ON c.id = e.case_id
		 WHERE c.archived_at IS NULL AND e.reimbursable AND e.advance_milestone_id IS NULL
		 GROUP BY c.id, c.name ORDER BY MIN(e.spent_on), c.id`)
	if err != nil {
		return nil, fmt.Errorf("list unbilled advances: %w", err)
	}
	defer func() { _ = rows.Close() }()
	result := []AdvanceDue{}
	for rows.Next() {
		var due AdvanceDue
		if err := rows.Scan(&due.CaseID, &due.CaseName, &due.Count, &due.Amount); err != nil {
			return nil, fmt.Errorf("scan unbilled advance: %w", err)
		}
		result = append(result, due)
	}
	return result, rows.Err()
}
