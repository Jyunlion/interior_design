package store

import (
	"context"
	"fmt"
	"sort"
	"strconv"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type AnnualMonth struct {
	Month      string `json:"month"`
	Received   int64  `json:"received"`
	Spent      int64  `json:"spent"`
	Net        int64  `json:"net"`
	AdvanceIn  int64  `json:"advanceIn"`
	AdvanceOut int64  `json:"advanceOut"`

	StudioCosts      int64 `json:"studioCosts"`
	AfterStudioCosts int64 `json:"afterStudioCosts"`
}

type AnnualCase struct {
	CaseID        int64  `json:"caseId"`
	CaseName      string `json:"caseName"`
	ContractTotal int64  `json:"contractTotal"`
	Received      int64  `json:"received"`
	Spent         int64  `json:"spent"`
	Net           int64  `json:"net"`
}

type AnnualSummary struct {
	Year             string        `json:"year"`
	From             string        `json:"from"`
	To               string        `json:"to"`
	AsOf             string        `json:"asOf"`
	Studio           Studio        `json:"studio"`
	Months           []AnnualMonth `json:"months"`
	Received         int64         `json:"received"`
	Spent            int64         `json:"spent"`
	Net              int64         `json:"net"`
	AdvanceIn        int64         `json:"advanceIn"`
	AdvanceOut       int64         `json:"advanceOut"`
	ReceivedByMethod []MethodTotal `json:"receivedByMethod"`
	Cases            []AnnualCase  `json:"cases"`

	StudioCosts      int64 `json:"studioCosts"`
	AfterStudioCosts int64 `json:"afterStudioCosts"`
}

func ParseAnnualYear(year string, now time.Time) (time.Time, error) {
	parsed, err := strconv.Atoi(year)
	if err != nil || len(year) != 4 || parsed < 2000 || parsed > 2100 {
		return time.Time{}, fmt.Errorf("%w: year must be YYYY", ErrInvalid)
	}
	if parsed > now.In(domain.Taipei).Year() {
		return time.Time{}, fmt.Errorf("%w: year is in the future", ErrInvalid)
	}
	return time.Date(parsed, time.January, 1, 0, 0, 0, 0, domain.Taipei), nil
}

func (s *Store) AnnualSummary(ctx context.Context, year string) (AnnualSummary, error) {
	now := s.Now()
	start, err := ParseAnnualYear(year, now)
	if err != nil {
		return AnnualSummary{}, err
	}
	end := start.AddDate(1, 0, 0)
	asOf := end.Add(-time.Second)
	if now.Before(asOf) {
		asOf = now
	}
	summary := AnnualSummary{
		Year: start.Format("2006"),
		From: start.Format(time.DateOnly),
		To:   end.AddDate(0, 0, -1).Format(time.DateOnly),
		AsOf: asOf.In(domain.Taipei).Format(time.DateOnly),
	}
	var collections []ReportCollection
	var expenses []ReportExpense
	var studioCosts plannedStudioCosts
	err = s.Together(ctx,
		readInto(&studioCosts, s.plannedStudioCosts),
		readInto(&summary.Studio, s.GetStudio),
		readInto(&collections, func(ctx context.Context) ([]ReportCollection, error) { return s.reportCollections(ctx, start, end) }),
		readInto(&expenses, func(ctx context.Context) ([]ReportExpense, error) { return s.reportPaidExpenses(ctx, start, end) }))
	if err != nil {
		return AnnualSummary{}, err
	}
	studioPayments, err := studioCosts.paidBetween(summary.From, summary.AsOf)
	if err != nil {
		return AnnualSummary{}, err
	}
	summary.summarize(start, collections, expenses, studioPayments)
	if err := s.addAnnualContracts(ctx, summary.Cases); err != nil {
		return AnnualSummary{}, err
	}
	return summary, nil
}

func (a *AnnualSummary) summarize(start time.Time, collections []ReportCollection, expenses []ReportExpense, studioPayments []StudioCostPayment) {
	lastMonth := a.AsOf[:7]
	a.Months = []AnnualMonth{}
	monthIndex := map[string]int{}
	for month := start; month.Format("2006-01") <= lastMonth && month.Year() == start.Year(); month = month.AddDate(0, 1, 0) {
		monthIndex[month.Format("2006-01")] = len(a.Months)
		a.Months = append(a.Months, AnnualMonth{Month: month.Format("2006-01")})
	}
	monthOf := func(day string) *AnnualMonth {
		if len(day) < 7 {
			return &AnnualMonth{}
		}
		i, ok := monthIndex[day[:7]]
		if !ok {
			return &AnnualMonth{}
		}
		return &a.Months[i]
	}
	cases := map[int64]*AnnualCase{}
	caseOf := func(id int64, name string) *AnnualCase {
		if c, ok := cases[id]; ok {
			return c
		}
		c := &AnnualCase{CaseID: id, CaseName: name}
		cases[id] = c
		return c
	}
	methods := make([]PaymentMethod, len(collections))
	amounts := make([]int64, len(collections))
	for i, c := range collections {
		methods[i], amounts[i] = c.Method, c.PaidAmount
		month := monthOf(c.PaidOn)
		month.Received += c.PaidAmount
		if c.Advance {
			month.AdvanceIn += c.PaidAmount
		}
		caseOf(c.CaseID, c.CaseName).Received += c.PaidAmount
	}
	for _, e := range expenses {
		month := monthOf(e.PaidOn)
		month.Spent += e.Amount
		if e.Advance {
			month.AdvanceOut += e.Amount
		}
		caseOf(e.CaseID, e.CaseName).Spent += e.Amount
	}
	for _, payment := range studioPayments {
		monthOf(payment.On).StudioCosts += payment.Amount
	}
	for i := range a.Months {
		month := &a.Months[i]
		month.Net = month.Received - month.Spent
		month.AfterStudioCosts = month.Net - month.StudioCosts
		a.StudioCosts += month.StudioCosts
		a.Received += month.Received
		a.Spent += month.Spent
		a.AdvanceIn += month.AdvanceIn
		a.AdvanceOut += month.AdvanceOut
	}
	a.Net = a.Received - a.Spent
	a.AfterStudioCosts = a.Net - a.StudioCosts
	a.ReceivedByMethod = totalsByMethod(methods, amounts)
	a.Cases = []AnnualCase{}
	for _, c := range cases {
		c.Net = c.Received - c.Spent
		a.Cases = append(a.Cases, *c)
	}
	sort.Slice(a.Cases, func(i, j int) bool { return a.Cases[i].CaseID < a.Cases[j].CaseID })
}

func (s *Store) addAnnualContracts(ctx context.Context, cases []AnnualCase) error {
	if len(cases) == 0 {
		return nil
	}
	ids := make([]int64, len(cases))
	index := map[int64]int{}
	for i, c := range cases {
		ids[i] = c.CaseID
		index[c.CaseID] = i
	}
	return eachRow(ctx, s.db, "annual case contracts",
		`SELECT c.id,
		   COALESCE((SELECT total FROM quotes q WHERE q.case_id = c.id AND q.status = ? ORDER BY q.version DESC LIMIT 1), 0) +
		   COALESCE((SELECT SUM(total) FROM change_orders o WHERE o.case_id = c.id AND o.status = ?), 0)
		 FROM cases c WHERE c.id = ANY(?)`, []any{QuoteConfirmed, ChangeOrderApproved, ids},
		func(row rowScanner) error {
			var caseID, total int64
			if err := row.Scan(&caseID, &total); err != nil {
				return err
			}
			cases[index[caseID]].ContractTotal = total
			return nil
		})
}
