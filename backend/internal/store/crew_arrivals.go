package store

import (
	"context"
	"fmt"
	"time"
)

func arrivedSince(at *time.Time, startsOn string) *time.Time {
	if at == nil || taipeiDate(at) < startsOn {
		return nil
	}
	return at
}

func (s *Store) ArriveOnSite(ctx context.Context, visit CrewAssignment) error {
	if visit.DoneAt != nil || visit.CalledOffAt != nil || visit.StartsOn > s.today() {
		return fmt.Errorf("%w: this visit is not under way", ErrWrongState)
	}
	if visit.ArrivedAt != nil {
		return nil
	}
	return recordArrival(ctx, s.db, visit.ID, s.timestamp())
}

func recordArrival(ctx context.Context, db execer, visitID int64, at string) error {
	if _, err := db.ExecContext(ctx, `UPDATE crew_assignments SET arrived_at = ? WHERE id = ?`, at, visitID); err != nil {
		return fmt.Errorf("record that the crew arrived: %w", err)
	}
	return nil
}
