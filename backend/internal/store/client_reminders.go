package store

import (
	"context"
	"fmt"
)

func (s *Store) RecordQuoteReminder(ctx context.Context, id int64) (Quote, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		_, status, err := quoteState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != QuoteSent {
			return fmt.Errorf("%w: only a sent quote can be reminded", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE quotes SET last_reminded_at = ?, remind_count = remind_count + 1 WHERE id = ?`, s.timestamp(), id); err != nil {
			return fmt.Errorf("record quote reminder: %w", err)
		}
		return nil
	})
	if err != nil {
		return Quote{}, err
	}
	return s.loadQuote(ctx, id)
}

func (s *Store) RecordClientIntakeReminder(ctx context.Context, id int64) (ClientIntake, error) {
	intake, err := s.GetClientIntake(ctx, id)
	if err != nil {
		return ClientIntake{}, err
	}
	if intake.Status != IntakeWaiting {
		return ClientIntake{}, fmt.Errorf("%w: only an unfilled intake can be reminded", ErrWrongState)
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE client_intakes SET last_reminded_at = ?, remind_count = remind_count + 1 WHERE id = ?`, s.timestamp(), id); err != nil {
		return ClientIntake{}, fmt.Errorf("record intake reminder: %w", err)
	}
	return s.GetClientIntake(ctx, id)
}

func (s *Store) RecordChangeOrderReminder(ctx context.Context, id int64) (ChangeOrder, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		_, status, err := changeOrderState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != ChangeOrderSent {
			return fmt.Errorf("%w: only a sent change order can be reminded", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE change_orders SET last_reminded_at = ?, remind_count = remind_count + 1 WHERE id = ?`, s.timestamp(), id); err != nil {
			return fmt.Errorf("record change order reminder: %w", err)
		}
		return nil
	})
	if err != nil {
		return ChangeOrder{}, err
	}
	return s.loadChangeOrder(ctx, id)
}

func (order ChangeOrder) ForClient() ChangeOrder {
	order.Items = WithoutCosts(order.Items)
	order.LastRemindedAt = nil
	order.RemindCount = 0
	return order
}
