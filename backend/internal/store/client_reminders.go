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
		if _, err := tx.ExecContext(ctx, `UPDATE quotes SET last_reminded_at = ? WHERE id = ?`, s.timestamp(), id); err != nil {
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
	if _, err := s.db.ExecContext(ctx, `UPDATE client_intakes SET last_reminded_at = ? WHERE id = ?`, s.timestamp(), id); err != nil {
		return ClientIntake{}, fmt.Errorf("record intake reminder: %w", err)
	}
	return s.GetClientIntake(ctx, id)
}
