package store

import (
	"context"
	"fmt"
	"strconv"
	"strings"
)

const visitStillOn = `ap.move_told_at IS NULL`

func (tx *Tx) markVisitsMoving(ctx context.Context, person string, period AwayPeriod, today, now string) error {
	kind, number, _ := strings.Cut(person, ":")
	id, err := strconv.ParseInt(number, 10, 64)
	if err != nil {
		return nil
	}
	query := map[string]string{
		"case":   `UPDATE case_appointments SET move_told_at = ? WHERE case_id = ? AND starts_on >= ? AND starts_on <= ?`,
		"intake": `UPDATE client_intakes SET meeting_move_told_at = ? WHERE id = ? AND meeting_on >= ? AND meeting_on <= ?`,
	}[kind]
	if query == "" {
		return nil
	}
	if _, err := tx.ExecContext(ctx, query, now, id, max(period.StartsOn, today), period.EndsOn); err != nil {
		return fmt.Errorf("mark visits moving: %w", err)
	}
	return nil
}

func (tx *Tx) markShiftedVisitsMoving(ctx context.Context, caseID int64, shifted []ShiftedAppointment, now string) error {
	for _, visit := range shifted {
		if _, err := tx.ExecContext(ctx, `UPDATE case_appointments SET move_told_at = ? WHERE id = ? AND case_id = ? AND starts_on = ? AND starts_at = ?`,
			now, visit.ID, caseID, visit.StartsOn, visit.StartsAt); err != nil {
			return fmt.Errorf("mark shifted visits moving: %w", err)
		}
	}
	return nil
}
