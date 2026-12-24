package store

import (
	"context"
	"fmt"
	"time"
)

const (
	usualPayeesShown = 30
	usualPayeeDays   = 365
)

type ExpensePayee struct {
	Payee string `json:"payee"`
	Trade string `json:"trade"`
	Times int    `json:"times"`
}

func (s *Store) ListExpensePayees(ctx context.Context) ([]ExpensePayee, error) {
	since := s.Now().AddDate(0, 0, -usualPayeeDays).Format(time.DateOnly)
	payees := []ExpensePayee{}
	err := eachRow(ctx, s.db, "expense payees",
		`SELECT payee, COALESCE((array_agg(trade ORDER BY id DESC) FILTER (WHERE trade <> ''))[1], ''), COUNT(*)
		 FROM case_expenses WHERE spent_on >= ? AND `+notOfSample("case_id")+` GROUP BY payee ORDER BY COUNT(*) DESC, MAX(spent_on) DESC, payee LIMIT ?`, []any{since, usualPayeesShown},
		func(row rowScanner) error {
			var payee ExpensePayee
			if err := row.Scan(&payee.Payee, &payee.Trade, &payee.Times); err != nil {
				return fmt.Errorf("scan expense payee: %w", err)
			}
			payees = append(payees, payee)
			return nil
		})
	return payees, err
}
