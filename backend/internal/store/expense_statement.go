package store

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type ExpenseMatchCandidate struct {
	ID            int64  `json:"id"`
	CaseID        int64  `json:"caseId"`
	CaseName      string `json:"caseName"`
	Payee         string `json:"payee"`
	Trade         string `json:"trade"`
	Amount        int64  `json:"amount"`
	SpentOn       string `json:"spentOn"`
	Paid          bool   `json:"paid"`
	PaidOn        string `json:"paidOn"`
	ExpectedPayOn string `json:"expectedPayOn"`
	DayGap        int    `json:"dayGap"`
	CrewName      string `json:"crewName,omitempty"`
	StudioCostID  int64  `json:"studioCostId,omitempty"`
}

type ExpenseMatchLine struct {
	domain.BankWithdrawal
	Status   domain.ExpenseMatchStatus `json:"status"`
	Recorded *ExpenseMatchCandidate    `json:"recorded"`
	Possible []ExpenseMatchCandidate   `json:"possible"`

	Together  []ExpenseMatchCandidate `json:"together,omitempty"`
	Contested bool                    `json:"contested,omitempty"`
}

type ExpenseStatementMatch struct {
	Lines        []ExpenseMatchLine `json:"lines"`
	IgnoredLines int                `json:"ignoredLines"`
}

func (s *Store) MatchExpenseStatement(ctx context.Context, input BankStatementInput) (ExpenseStatementMatch, error) {
	if strings.TrimSpace(input.Text) == "" {
		return ExpenseStatementMatch{}, fmt.Errorf("%w: paste bank or card statement text", ErrInvalid)
	}
	if len(input.Text) > domain.MaxBankStatementBytes {
		return ExpenseStatementMatch{}, fmt.Errorf("%w: statement is too long", ErrInvalid)
	}
	statement := domain.ParseWithdrawals(input.Text, s.today())
	result := ExpenseStatementMatch{Lines: []ExpenseMatchLine{}, IgnoredLines: statement.IgnoredLines}
	if len(statement.Withdrawals) == 0 {
		return result, nil
	}
	candidates, err := s.expenseMatchCandidates(ctx, statement.Withdrawals)
	if err != nil {
		return ExpenseStatementMatch{}, err
	}
	book, err := s.crewPayeeBook(ctx)
	if err != nil {
		return ExpenseStatementMatch{}, err
	}
	pool := make([]domain.ExpenseCandidate, len(candidates))
	for i, c := range candidates {
		identity := book.Identify(c.Payee)
		if identity.CrewName != c.Payee {
			candidates[i].CrewName = identity.CrewName
		}
		pool[i] = domain.ExpenseCandidate{Payee: c.Payee, Amount: c.Amount, Paid: c.Paid, SpentOn: c.SpentOn, PaidOn: c.PaidOn, ExpectedPayOn: c.ExpectedPayOn, Identity: identity, StudioCost: c.StudioCostID != 0}
	}
	pick := func(option domain.ExpenseOption) ExpenseMatchCandidate {
		candidate := candidates[option.Candidate]
		candidate.DayGap = option.DayGap
		return candidate
	}
	for i, match := range domain.MatchWithdrawals(statement.Withdrawals, pool) {
		line := ExpenseMatchLine{BankWithdrawal: statement.Withdrawals[i], Status: match.Status, Contested: match.Contested, Possible: []ExpenseMatchCandidate{}}
		if match.Recorded != nil {
			recorded := pick(*match.Recorded)
			line.Recorded = &recorded
		}
		for _, option := range match.Together {
			line.Together = append(line.Together, pick(option))
		}
		for _, option := range match.Possible {
			line.Possible = append(line.Possible, pick(option))
		}
		result.Lines = append(result.Lines, line)
	}
	return result, nil
}

func (s *Store) crewPayeeBook(ctx context.Context) (domain.PayeeBook, error) {
	crews, visits := []domain.CrewNames{}, []domain.VisitPhone{}
	err := eachRow(ctx, s.db, "crew names",
		`SELECT id, name, aliases, 0, '', '' FROM crew_contacts
		 UNION ALL
		 SELECT DISTINCT 0, btrim(a.crew_name), '', a.case_id, a.trade, regexp_replace(regexp_replace(a.crew_phone, '[^0-9]', '', 'g'), '^886', '0')
		 FROM crew_assignments a JOIN `+realCases+` c ON c.id = a.case_id
		 WHERE btrim(a.crew_name) <> '' AND a.crew_phone ~ '[0-9]' AND NOT EXISTS (SELECT 1 FROM crew_contacts k WHERE lower(k.name) = lower(btrim(a.crew_name)))
		 ORDER BY 1`, nil, func(row rowScanner) error {
			var crew domain.CrewNames
			var visit domain.VisitPhone
			var aliases string
			if err := row.Scan(&crew.ID, &crew.Name, &aliases, &visit.CaseID, &visit.Trade, &visit.Phone); err != nil {
				return err
			}
			if visit.CaseID != 0 {
				visit.Name = crew.Name
				visits = append(visits, visit)
				return nil
			}
			crew.Names = append([]string{crew.Name}, splitLines(aliases)...)
			crews = append(crews, crew)
			return nil
		})
	return domain.NewPayeeBook(crews, visits...), err
}

func (c plannedStudioCosts) statementCandidates(first, last time.Time) []ExpenseMatchCandidate {
	from := first.AddDate(0, 0, min(-domain.ExpensePossibleWindowDays, 1-first.Day()))
	to := later(last.AddDate(0, 0, domain.ExpensePossibleWindowDays), last.AddDate(0, 1, -last.Day()))
	candidates := []ExpenseMatchCandidate{}
	for _, payment := range c.dueBetween(from, to) {
		if payment.Amount > 0 {
			candidates = append(candidates, ExpenseMatchCandidate{ID: payment.CostID, StudioCostID: payment.CostID, Payee: payment.Name, Amount: payment.Amount, SpentOn: payment.On, Paid: true, PaidOn: payment.On})
		}
	}
	return candidates
}

func later(a, b time.Time) time.Time {
	if a.After(b) {
		return a
	}
	return b
}

func (s *Store) expenseMatchCandidates(ctx context.Context, withdrawals []domain.BankWithdrawal) ([]ExpenseMatchCandidate, error) {
	dates := make([]string, len(withdrawals))
	for i, w := range withdrawals {
		dates[i] = w.Date
	}
	sort.Strings(dates)
	first, err := time.Parse(time.DateOnly, dates[0])
	if err != nil {
		return nil, fmt.Errorf("expense statement range: %w", err)
	}
	last, err := time.Parse(time.DateOnly, dates[len(dates)-1])
	if err != nil {
		return nil, fmt.Errorf("expense statement range: %w", err)
	}
	from := first.AddDate(0, 0, -domain.ExpensePossibleWindowDays).Format(time.DateOnly)
	to := last.AddDate(0, 0, domain.ExpensePossibleWindowDays).Format(time.DateOnly)
	studioCosts, err := s.plannedStudioCosts(ctx)
	if err != nil {
		return nil, err
	}
	candidates := studioCosts.statementCandidates(first, last)
	unpaidBefore := last.AddDate(0, 0, domain.ExpenseRecordedWindowDays).Format(time.DateOnly)
	rows, err := s.db.QueryContext(ctx,
		`SELECT e.id, e.case_id, c.name, e.payee, e.trade, e.amount, e.spent_on, e.paid, COALESCE(e.paid_on, ''), COALESCE(e.expected_pay_on, '')
		 FROM case_expenses e JOIN `+realCases+` c ON c.id = e.case_id
		 WHERE (e.paid = 1 AND (e.spent_on BETWEEN ? AND ? OR e.paid_on BETWEEN ? AND ?)) OR (e.paid = 0 AND e.spent_on <= ?)
		 ORDER BY e.spent_on, e.id`,
		from, to, from, to, unpaidBefore)
	if err != nil {
		return nil, fmt.Errorf("list expense match candidates: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var c ExpenseMatchCandidate
		var paid int
		if err := rows.Scan(&c.ID, &c.CaseID, &c.CaseName, &c.Payee, &c.Trade, &c.Amount, &c.SpentOn, &paid, &c.PaidOn, &c.ExpectedPayOn); err != nil {
			return nil, fmt.Errorf("scan expense match candidate: %w", err)
		}
		c.Paid = paid == 1
		candidates = append(candidates, c)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate expense match candidates: %w", err)
	}
	return candidates, nil
}
