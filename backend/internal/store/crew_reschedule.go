package store

import (
	"context"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

type CrewRescheduleInput struct {
	Name     string `json:"name"`
	StartsOn string `json:"startsOn"`
	EndsOn   string `json:"endsOn"`
	Reason   string `json:"reason"`
}

type CrewRescheduleRequest struct {
	RequestedAt time.Time `json:"requestedAt"`
	By          string    `json:"by"`
	StartsOn    string    `json:"startsOn"`
	EndsOn      string    `json:"endsOn"`
	Reason      string    `json:"reason"`
}

const maxRescheduleReasonRunes = 300

func (s *Store) normalizedReschedule(ctx context.Context, current CrewAssignment, input CrewRescheduleInput) (CrewRescheduleInput, error) {
	input.Reason = strings.TrimSpace(input.Reason)
	input.EndsOn = strings.TrimSpace(input.EndsOn)
	var err error
	if input.Name, err = signerName(input.Name); err != nil {
		return input, err
	}
	if input.Reason == "" {
		return input, fmt.Errorf("%w: reschedule reason is required", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Reason) > maxRescheduleReasonRunes {
		return input, fmt.Errorf("%w: reschedule reason is too long", ErrInvalid)
	}
	starts, err := time.Parse(time.DateOnly, input.StartsOn)
	if err != nil {
		return input, fmt.Errorf("%w: proposed start date must be YYYY-MM-DD", ErrInvalid)
	}
	today := s.taipeiToday()
	if input.StartsOn < today && input.StartsOn != current.StartsOn {
		return input, fmt.Errorf("%w: proposed start date is in the past", ErrInvalid)
	}
	if input.EndsOn == "" {
		if input.EndsOn, err = s.keptDurationEnd(ctx, current, input.StartsOn); err != nil {
			return input, err
		}
	}
	ends, err := time.Parse(time.DateOnly, input.EndsOn)
	if err != nil || ends.Before(starts) {
		return input, fmt.Errorf("%w: end date must not be before start date", ErrInvalid)
	}
	if input.StartsOn == current.StartsOn && input.EndsOn == current.EndsOn {
		return input, fmt.Errorf("%w: proposed dates are unchanged", ErrInvalid)
	}
	if input.EndsOn < today {
		return input, fmt.Errorf("%w: proposed end date is in the past", ErrInvalid)
	}
	return input, nil
}

func (s *Store) keptDurationEnd(ctx context.Context, current CrewAssignment, startsOn string) (string, error) {
	calendar, err := s.caseCalendar(ctx, s.db, current.CaseID)
	if err != nil {
		return "", err
	}
	if days := calendar.WorkingDaysBetween(current.StartsOn, current.EndsOn); days > 0 {
		return calendar.EndAfterWorkingDays(startsOn, days)
	}
	starts, err := time.Parse(time.DateOnly, startsOn)
	if err != nil {
		return "", err
	}
	return starts.AddDate(0, 0, assignmentDays(current)).Format(time.DateOnly), nil
}

func assignmentDays(a CrewAssignment) int {
	starts, errStart := time.Parse(time.DateOnly, a.StartsOn)
	ends, errEnd := time.Parse(time.DateOnly, a.EndsOn)
	if errStart != nil || errEnd != nil || ends.Before(starts) {
		return 0
	}
	return int(ends.Sub(starts).Hours() / 24)
}

func (s *Store) RequestCrewReschedule(ctx context.Context, id int64, input CrewRescheduleInput) (CrewAssignment, error) {
	current, err := s.GetCrewAssignment(ctx, id)
	if err != nil {
		return CrewAssignment{}, err
	}
	if current.DoneAt != nil {
		return CrewAssignment{}, fmt.Errorf("%w: crew already reported done", ErrWrongState)
	}
	input, err = s.normalizedReschedule(ctx, current, input)
	if err != nil {
		return CrewAssignment{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		result, err := tx.ExecContext(ctx,
			`UPDATE crew_assignments SET reschedule_requested_at = ?, reschedule_by = ?, reschedule_starts_on = ?, reschedule_ends_on = ?,
			 reschedule_reason = ?, confirmed_at = NULL, confirmed_by = ''
			 WHERE id = ? AND done_at IS NULL`,
			now, input.Name, input.StartsOn, input.EndsOn, input.Reason, id)
		if err != nil {
			return fmt.Errorf("request crew reschedule: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return fmt.Errorf("%w: crew already reported done", ErrWrongState)
		}
		return touchCase(ctx, tx, current.CaseID, now)
	})
	if err != nil {
		return CrewAssignment{}, err
	}
	return s.GetCrewAssignment(ctx, id)
}

func (s *Store) ResolveCrewReschedule(ctx context.Context, id int64, accept bool) (CrewAssignment, error) {
	current, err := s.GetCrewAssignment(ctx, id)
	if err != nil {
		return CrewAssignment{}, err
	}
	if current.Reschedule == nil {
		return CrewAssignment{}, fmt.Errorf("%w: no reschedule request", ErrWrongState)
	}
	if !accept {
		if _, err := s.db.ExecContext(ctx, `UPDATE crew_assignments SET reschedule_requested_at = NULL WHERE id = ?`, id); err != nil {
			return CrewAssignment{}, fmt.Errorf("dismiss crew reschedule: %w", err)
		}
		return s.GetCrewAssignment(ctx, id)
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		if err := moveCrewDates(ctx, tx, id, CrewDates{StartsOn: current.Reschedule.StartsOn, EndsOn: current.Reschedule.EndsOn}, now); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx,
			`UPDATE crew_assignments SET starts_on = reschedule_starts_on, ends_on = reschedule_ends_on,
			 reschedule_requested_at = NULL, confirmed_at = NULL, confirmed_by = ''
			 WHERE id = ? AND reschedule_requested_at IS NOT NULL`, id)
		if err != nil {
			return fmt.Errorf("accept crew reschedule: %w", err)
		}
		return touchCase(ctx, tx, current.CaseID, now)
	})
	if err != nil {
		return CrewAssignment{}, err
	}
	return s.GetCrewAssignment(ctx, id)
}
