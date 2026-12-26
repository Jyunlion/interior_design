package store

import (
	"context"
	"fmt"
)

type PhoneConfirmationInput struct {
	Confirmed bool `json:"confirmed"`
}

var errNothingToConfirm = fmt.Errorf("%w: this visit is not waiting for a confirmation", ErrWrongState)

func (s *Store) SetPhoneConfirmation(ctx context.Context, id int64, input PhoneConfirmationInput) (CrewAssignment, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		if _, err := lockCrewBeforeUpdate(ctx, tx, id); err != nil {
			return err
		}
		if input.Confirmed {
			return s.confirmByPhone(ctx, tx, id)
		}
		return takeBackPhoneConfirmation(ctx, tx, id)
	})
	if err != nil {
		return CrewAssignment{}, err
	}
	return s.GetCrewAssignment(ctx, id)
}

func (s *Store) confirmByPhone(ctx context.Context, tx *Tx, id int64) error {
	var startsOn, endsOn string
	var confirmed, waiting bool
	if err := tx.QueryRowContext(ctx,
		`SELECT CAST(`+crewEntryDayOf("a")+` AS TEXT), a.ends_on, a.confirmed_at IS NOT NULL, a.done_at IS NULL AND a.called_off_at IS NULL AND a.reschedule_requested_at IS NULL AND a.ends_on >= ?
		 FROM crew_assignments a WHERE a.id = ?`, s.today(), id).Scan(scanEntryDay(&startsOn), &endsOn, &confirmed, &waiting); err != nil {
		return notFoundIfNoRows(err)
	}
	if confirmed {
		return nil
	}
	if !waiting {
		return errNothingToConfirm
	}
	now := s.timestamp()
	if err := tx.execTogether(ctx, []statement{
		{`INSERT INTO crew_date_sends (crew_assignment_id, starts_on, ends_on, sent_at, by_phone) VALUES (?, ?, ?, ?, TRUE) ON CONFLICT DO NOTHING`, []any{id, startsOn, endsOn, now}},
		{`UPDATE crew_assignments SET confirmed_at = ?, confirmed_by = '' WHERE id = ?`, []any{now, id}},
	}); err != nil {
		return fmt.Errorf("confirm crew by phone: %w", err)
	}
	return nil
}

func takeBackPhoneConfirmation(ctx context.Context, tx *Tx, id int64) error {
	if err := tx.execTogether(ctx, []statement{
		{`DELETE FROM crew_date_sends d USING crew_assignments a WHERE a.id = ? AND d.crew_assignment_id = a.id AND d.by_phone AND a.confirmed_by = '' AND d.sent_at = a.confirmed_at`, []any{id}},
		{`UPDATE crew_assignments SET confirmed_at = NULL WHERE id = ? AND confirmed_by = ''`, []any{id}},
	}); err != nil {
		return fmt.Errorf("take back phone confirmation: %w", err)
	}
	return nil
}
