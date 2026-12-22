package store

import (
	"database/sql"
	"encoding/json"
	"fmt"
)

const unpaidExpensesColumn = `
	(SELECT json_agg(json_build_object('amount', e.amount, 'expectedPayOn', COALESCE(e.expected_pay_on, ''), 'claimRecordedAt', COALESCE(k.resolved_at, '')))
		FROM case_expenses e LEFT JOIN crew_claims k ON k.expense_id = e.id
		WHERE e.case_id = cases.id AND e.paid = 0 AND (COALESCE(e.expected_pay_on, '') <> '' OR k.resolved_at IS NOT NULL))`

type unpaidExpense struct {
	Amount          int64  `json:"amount"`
	ExpectedPayOn   string `json:"expectedPayOn"`
	ClaimRecordedAt string `json:"claimRecordedAt"`
}

func (summary *CaseSummary) addPayablesDue(raw sql.NullString, today string) error {
	if !raw.Valid || raw.String == "" {
		return nil
	}
	var unpaid []unpaidExpense
	if err := json.Unmarshal([]byte(raw.String), &unpaid); err != nil {
		return fmt.Errorf("decode unpaid expenses: %w", err)
	}
	for _, expense := range unpaid {
		_, dueOn := unpaidDueOn(expense.ExpectedPayOn, expense.ClaimRecordedAt)
		if dueOn == "" || dueOn > today {
			continue
		}
		summary.PayablesDue++
		summary.PayablesDueAmount += expense.Amount
		if summary.PayablesDueOn == "" || dueOn < summary.PayablesDueOn {
			summary.PayablesDueOn = dueOn
		}
	}
	return nil
}
