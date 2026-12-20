package store

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const UnpaidLaborIdleDays = 7

type laborPayRow struct {
	scheduleID int64
	caseID     int64
	crewName   string
	trade      string
	endsOn     string
	payable    int64
	lastWorkOn string
	claimed    int64
	recorded   int64
}

type laborExpense struct {
	Trade  string `json:"trade"`
	Amount int64  `json:"amount"`
}

func recordedLabor(raw, trade string) (int64, error) {
	if raw == "" {
		return 0, nil
	}
	var expenses []laborExpense
	if err := json.Unmarshal([]byte(raw), &expenses); err != nil {
		return 0, fmt.Errorf("decode labor expenses: %w", err)
	}
	var total int64
	for _, expense := range expenses {
		if domain.SameTrade(expense.Trade, trade) {
			total += expense.Amount
		}
	}
	return total, nil
}

type unpaidLabor struct {
	crews      int
	amount     int64
	scheduleID int64
}

type laborGroupKey struct {
	caseID   int64
	crewName string
	trade    string
}

type laborGroup struct {
	key        laborGroupKey
	payable    int64
	claimed    int64
	recorded   int64
	due        bool
	scheduleID int64
}

func unpaidLaborByCase(rows []laborPayRow, today string) map[int64]unpaidLabor {
	idleBefore := idleCutoff(today)
	groups := []*laborGroup{}
	byKey := map[laborGroupKey]*laborGroup{}
	for _, row := range rows {
		key := laborGroupKey{row.caseID, row.crewName, domain.TradeKey(row.trade)}
		group := byKey[key]
		if group == nil {
			group = &laborGroup{key: key, recorded: row.recorded}
			byKey[key] = group
			groups = append(groups, group)
		}
		group.payable += row.payable
		group.claimed += row.claimed
		group.scheduleID = row.scheduleID
		if row.endsOn < today || (row.lastWorkOn != "" && row.lastWorkOn <= idleBefore) {
			group.due = true
		}
	}
	result := map[int64]unpaidLabor{}
	for _, group := range groups {
		owed := group.payable - group.claimed - group.recorded
		if !group.due || owed <= 0 {
			continue
		}
		entry := result[group.key.caseID]
		if entry.crews == 0 {
			entry.scheduleID = group.scheduleID
		}
		entry.crews++
		entry.amount += owed
		result[group.key.caseID] = entry
	}
	return result
}

func idleCutoff(today string) string {
	day, err := time.Parse(time.DateOnly, today)
	if err != nil {
		return ""
	}
	return day.AddDate(0, 0, -UnpaidLaborIdleDays).Format(time.DateOnly)
}

func (s *Store) withUnpaidLabor(ctx context.Context, scope caseScope, cases []CaseWithSummary, now time.Time) ([]CaseWithSummary, error) {
	where, args := scope.filter("a.case_id")
	rows := []laborPayRow{}
	err := eachRow(ctx, s.db, "unpaid labor",
		`SELECT a.id, a.case_id, a.crew_name, a.trade, a.ends_on,
			a.day_rate * COALESCE((SELECT SUM(d.workers) FROM crew_labor_days d WHERE d.crew_assignment_id = a.id), 0),
			COALESCE((SELECT MAX(d.work_on) FROM crew_labor_days d WHERE d.crew_assignment_id = a.id), ''),
			COALESCE((SELECT SUM(k.amount) FROM crew_claims k WHERE k.crew_assignment_id = a.id AND k.status <> 'returned'), 0),
			COALESCE((SELECT CAST(json_agg(json_build_object('trade', e.trade, 'amount', e.amount)) AS TEXT) FROM case_expenses e WHERE e.case_id = a.case_id AND TRIM(e.payee) = a.crew_name
				AND NOT e.reimbursable AND NOT EXISTS (SELECT 1 FROM crew_claims k WHERE k.expense_id = e.id)), '')
		 FROM crew_assignments a JOIN cases c ON c.id = a.case_id
		 WHERE `+where+` AND c.archived_at IS NULL AND a.day_rate IS NOT NULL AND a.crew_name <> ''
			AND EXISTS (SELECT 1 FROM crew_labor_days d WHERE d.crew_assignment_id = a.id)
		 ORDER BY a.case_id, a.starts_on, a.id`, args,
		func(row rowScanner) error {
			var r laborPayRow
			var rawExpenses string
			if err := row.Scan(&r.scheduleID, &r.caseID, &r.crewName, &r.trade, &r.endsOn, &r.payable, &r.lastWorkOn, &r.claimed, &rawExpenses); err != nil {
				return err
			}
			recorded, err := recordedLabor(rawExpenses, r.trade)
			if err != nil {
				return err
			}
			r.recorded = recorded
			rows = append(rows, r)
			return nil
		})
	if err != nil {
		return nil, err
	}
	unpaid := unpaidLaborByCase(rows, now.In(domain.Taipei).Format(time.DateOnly))
	for i := range cases {
		entry := unpaid[cases[i].ID]
		cases[i].Summary.UnpaidLabor = entry.crews
		cases[i].Summary.UnpaidLaborAmount = entry.amount
		cases[i].Summary.UnpaidLaborScheduleID = entry.scheduleID
	}
	return cases, nil
}
