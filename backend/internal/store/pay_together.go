package store

import (
	"context"
	"fmt"
	"slices"
)

func (s *Store) changeAlone(ctx context.Context, table string, change func(tx *Tx) error) error {
	return s.inTx(ctx, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx, `LOCK TABLE `+table+` IN SHARE ROW EXCLUSIVE MODE`); err != nil {
			return fmt.Errorf("lock %s: %w", table, err)
		}
		return change(tx)
	})
}

func payTogether(ctx context.Context, tx *Tx, lines []payoutLine, paidOn, now string) error {
	for _, line := range lines {
		if _, _, err := markExpensePaid(ctx, tx, line.expenseID, paidOn); err != nil {
			return err
		}
		if err := touchCase(ctx, tx, line.caseID, now); err != nil {
			return err
		}
	}
	return nil
}

func (payout lockedPayout) unpay(ctx context.Context, tx *Tx, now string) error {
	stillPaid := payout.isWhole() && !slices.ContainsFunc(payout.lines, func(line payoutLine) bool { return !line.paid || line.paidOn != payout.paidOn })
	if !stillPaid {
		return fmt.Errorf("%w: this payout was changed after it was recorded", ErrWrongState)
	}
	for _, line := range payout.lines {
		if _, err := tx.ExecContext(ctx, `UPDATE case_expenses SET paid = 0, paid_on = NULL, expected_pay_on = ? WHERE id = ?`, nullableDate(line.keptPayOn), line.expenseID); err != nil {
			return fmt.Errorf("undo expense payment: %w", err)
		}
		if err := touchCase(ctx, tx, line.caseID, now); err != nil {
			return err
		}
	}
	return nil
}
