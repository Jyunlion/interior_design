package store

import (
	"context"
	"slices"
	"sort"
	"strconv"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const PayeeLargePaymentThreshold int64 = 20010

type PayeeAnnualExpense struct {
	ExpenseID int64  `json:"expenseId"`
	CaseID    int64  `json:"caseId"`
	CaseName  string `json:"caseName"`
	PaidOn    string `json:"paidOn"`
	Payee     string `json:"payee"`
	Trade     string `json:"trade"`
	Note      string `json:"note"`
	Amount    int64  `json:"amount"`
	Advance   bool   `json:"advance"`

	LaborReceipt *LaborReceiptMark `json:"laborReceipt,omitempty"`
}

type PayeeAnnualRow struct {
	Key        string               `json:"key"`
	CrewID     int64                `json:"crewId"`
	Name       string               `json:"name"`
	Aliases    []string             `json:"aliases"`
	Trades     []string             `json:"trades"`
	Paid       int64                `json:"paid"`
	Count      int                  `json:"count"`
	LargeCount int                  `json:"largeCount"`
	Advance    int64                `json:"advance"`
	Expenses   []PayeeAnnualExpense `json:"expenses"`
}

type PayeeAnnual struct {
	Year           string           `json:"year"`
	From           string           `json:"from"`
	To             string           `json:"to"`
	AsOf           string           `json:"asOf"`
	Studio         Studio           `json:"studio"`
	LargeThreshold int64            `json:"largeThreshold"`
	Paid           int64            `json:"paid"`
	Count          int              `json:"count"`
	LargeCount     int              `json:"largeCount"`
	Advance        int64            `json:"advance"`
	Payees         []PayeeAnnualRow `json:"payees"`
}

type payeeCrew struct {
	id     int64
	name   string
	trades []string
}

func (s *Store) PayeeAnnual(ctx context.Context, year string) (PayeeAnnual, error) {
	now := s.Now()
	start, err := ParseAnnualYear(year, now)
	if err != nil {
		return PayeeAnnual{}, err
	}
	end := start.AddDate(1, 0, 0)
	asOf := end.Add(-time.Second)
	if now.Before(asOf) {
		asOf = now
	}
	result := PayeeAnnual{
		Year:           start.Format("2006"),
		From:           start.Format(time.DateOnly),
		To:             end.AddDate(0, 0, -1).Format(time.DateOnly),
		AsOf:           asOf.In(domain.Taipei).Format(time.DateOnly),
		LargeThreshold: PayeeLargePaymentThreshold,
	}
	var crews map[string]*payeeCrew
	var expenses []PayeeAnnualExpense
	err = s.Together(ctx,
		readInto(&result.Studio, s.GetStudio),
		readInto(&crews, s.payeeCrewsByName),
		readInto(&expenses, func(ctx context.Context) ([]PayeeAnnualExpense, error) { return s.payeeAnnualExpenses(ctx, start, end) }))
	if err != nil {
		return PayeeAnnual{}, err
	}
	result.group(crews, expenses)
	return result, nil
}

func (s *Store) payeeCrewsByName(ctx context.Context) (map[string]*payeeCrew, error) {
	byName := map[string]*payeeCrew{}
	byAlias := map[string]*payeeCrew{}
	err := eachRow(ctx, s.db, "payee crews", `SELECT id, name, aliases, trades FROM crew_contacts ORDER BY id`, nil,
		func(row rowScanner) error {
			var aliases, trades string
			crew := &payeeCrew{}
			if err := row.Scan(&crew.id, &crew.name, &aliases, &trades); err != nil {
				return err
			}
			crew.trades = splitLines(trades)
			if _, ok := byName[crew.name]; !ok {
				byName[crew.name] = crew
			}
			for _, alias := range splitLines(aliases) {
				if _, ok := byAlias[alias]; !ok {
					byAlias[alias] = crew
				}
			}
			return nil
		})
	if err != nil {
		return nil, err
	}
	for alias, crew := range byAlias {
		if _, ok := byName[alias]; !ok {
			byName[alias] = crew
		}
	}
	return byName, nil
}

func (s *Store) payeeAnnualExpenses(ctx context.Context, from, to time.Time) ([]PayeeAnnualExpense, error) {
	expenses := []PayeeAnnualExpense{}
	err := eachRow(ctx, s.db, "payee annual expenses",
		`SELECT e.id, c.id, c.name, e.paid_on, e.payee, e.trade, e.note, e.amount, e.reimbursable, e.invoice_no, `+laborReceiptColumns("e.id")+`
		 FROM case_expenses e JOIN `+realCases+` c ON c.id = e.case_id
		 WHERE e.paid = 1 AND e.paid_on >= ? AND e.paid_on < ?
		 ORDER BY e.paid_on, e.spent_on, e.id`, []any{from.Format(time.DateOnly), to.Format(time.DateOnly)},
		func(row rowScanner) error {
			var e PayeeAnnualExpense
			var invoiceNo string
			var receipt LaborReceiptMark
			if err := row.Scan(&e.ExpenseID, &e.CaseID, &e.CaseName, &e.PaidOn, &e.Payee, &e.Trade, &e.Note, &e.Amount, &e.Advance, &invoiceNo, &receipt.ID, &receipt.Returned); err != nil {
				return err
			}
			e.LaborReceipt = receipt.of(e.Payee, invoiceNo, true)
			expenses = append(expenses, e)
			return nil
		})
	return expenses, err
}

func (p *PayeeAnnual) group(crews map[string]*payeeCrew, expenses []PayeeAnnualExpense) {
	rows := map[string]*PayeeAnnualRow{}
	crewTrades := map[string][]string{}
	order := []string{}
	for _, e := range expenses {
		key, name := "payee:"+e.Payee, e.Payee
		var crewID int64
		if crew, ok := crews[e.Payee]; ok {
			key, name, crewID = "crew:"+strconv.FormatInt(crew.id, 10), crew.name, crew.id
			crewTrades[key] = crew.trades
		}
		row, ok := rows[key]
		if !ok {
			row = &PayeeAnnualRow{Key: key, CrewID: crewID, Name: name, Aliases: []string{}, Trades: []string{}, Expenses: []PayeeAnnualExpense{}}
			rows[key] = row
			order = append(order, key)
		}
		row.add(e)
	}
	p.Payees = make([]PayeeAnnualRow, 0, len(order))
	for _, key := range order {
		row := rows[key]
		if len(row.Trades) == 0 && crewTrades[key] != nil {
			row.Trades = append(row.Trades, crewTrades[key]...)
		}
		p.Paid += row.Paid
		p.Count += row.Count
		p.LargeCount += row.LargeCount
		p.Advance += row.Advance
		p.Payees = append(p.Payees, *row)
	}
	sort.SliceStable(p.Payees, func(i, j int) bool {
		if p.Payees[i].Paid != p.Payees[j].Paid {
			return p.Payees[i].Paid > p.Payees[j].Paid
		}
		return p.Payees[i].Name < p.Payees[j].Name
	})
}

func (row *PayeeAnnualRow) add(e PayeeAnnualExpense) {
	row.Paid += e.Amount
	row.Count++
	if e.Amount >= PayeeLargePaymentThreshold {
		row.LargeCount++
	}
	if e.Advance {
		row.Advance += e.Amount
	}
	if e.Payee != row.Name && !slices.Contains(row.Aliases, e.Payee) {
		row.Aliases = append(row.Aliases, e.Payee)
	}
	if e.Trade != "" && !slices.Contains(row.Trades, e.Trade) {
		row.Trades = append(row.Trades, e.Trade)
	}
	row.Expenses = append(row.Expenses, e)
}
