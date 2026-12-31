package store

import (
	"cmp"
	"context"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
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

	PickedStartsOn string `json:"pickedStartsOn,omitempty"`
}

func (request CrewRescheduleRequest) shownBy(calendar domain.WorkCalendar, sundayWork bool) *CrewRescheduleRequest {
	if entersOn := calendar.CrewEntersOn(request.StartsOn, request.EndsOn, sundayWork); entersOn != request.StartsOn {
		request.PickedStartsOn, request.StartsOn = request.StartsOn, entersOn
	}
	return &request
}

const (
	maxRescheduleReasonRunes = 300
	maxRescheduleDays        = 365
)

func (s *Store) latestReschedule(current CrewAssignment) string {
	return shiftDate(max(s.taipeiToday(), current.EndsOn), maxRescheduleDays)
}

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
	latest := s.latestReschedule(current)
	if input.StartsOn > latest {
		return input, fmt.Errorf("%w: proposed date is too far away", ErrInvalid)
	}
	calendar, err := s.caseCalendar(ctx, s.db, current.CaseID)
	if err != nil {
		return input, err
	}
	calendar = calendar.ForCrew(current.SundayWork)
	if input.EndsOn == "" {
		if input.EndsOn, err = keptDurationEnd(calendar, current, input.StartsOn); err != nil {
			return input, err
		}
	}
	ends, err := time.Parse(time.DateOnly, input.EndsOn)
	if err != nil || ends.Before(starts) {
		return input, fmt.Errorf("%w: end date must not be before start date", ErrInvalid)
	}
	if input.EndsOn > latest {
		return input, fmt.Errorf("%w: proposed date is too far away", ErrInvalid)
	}
	if calendar.NobodyWorksBetween(input.StartsOn, input.EndsOn) {
		return input, fmt.Errorf("%w: no working day in the proposed dates", ErrInvalid)
	}
	if calendar.CrewEntersOn(input.StartsOn, input.EndsOn, false) == current.StartsOn && input.EndsOn == current.EndsOn {
		return input, fmt.Errorf("%w: proposed dates are unchanged", ErrInvalid)
	}
	if input.EndsOn < today {
		return input, fmt.Errorf("%w: proposed end date is in the past", ErrInvalid)
	}
	return input, nil
}

func keptDurationEnd(calendar domain.WorkCalendar, current CrewAssignment, startsOn string) (string, error) {
	entersOn, err := calendar.NextWorkingDay(startsOn)
	if err != nil {
		return "", err
	}
	if days := calendar.WorkingDaysBetween(current.StartsOn, current.EndsOn); days > 0 {
		return calendar.EndAfterWorkingDays(entersOn, days)
	}
	return shiftDate(entersOn, assignmentDays(current)), nil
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
			 reschedule_reason = ?, confirmed_at = NULL, confirmed_by = '',
			 reschedule_after_move = CASE WHEN reschedule_by <> '' THEN reschedule_after_move ELSE dates_changed_at IS NOT NULL AND known_starts_on <> '' END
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

var errRescheduleChanged = fmt.Errorf("%w: the crew asked for other dates since the page was opened", ErrContentChanged)

func (request CrewRescheduleRequest) shows(seen *CrewDates) bool {
	return seen == nil || *seen == CrewDates{StartsOn: request.StartsOn, EndsOn: request.EndsOn}
}

func (request CrewRescheduleRequest) lock(ctx context.Context, tx *Tx, id int64) error {
	var unchanged bool
	if err := tx.QueryRowContext(ctx,
		`SELECT reschedule_requested_at IS NOT NULL AND reschedule_starts_on = ? AND reschedule_ends_on = ? FROM crew_assignments WHERE id = ? FOR UPDATE`,
		cmp.Or(request.PickedStartsOn, request.StartsOn), request.EndsOn, id).Scan(&unchanged); err != nil {
		return notFoundIfNoRows(err)
	}
	if !unchanged {
		return errRescheduleChanged
	}
	return nil
}

func (s *Store) seenReschedule(ctx context.Context, id int64, seen *CrewDates) (*CrewRescheduleRequest, error) {
	if seen == nil {
		return nil, nil
	}
	current, err := s.GetCrewAssignment(ctx, id)
	if err != nil {
		return nil, err
	}
	if current.Reschedule == nil || !current.Reschedule.shows(seen) {
		return nil, errRescheduleChanged
	}
	return current.Reschedule, nil
}

func (s *Store) ResolveCrewReschedule(ctx context.Context, id int64, accept bool, seen *CrewDates) (CrewAssignment, error) {
	current, err := s.GetCrewAssignment(ctx, id)
	if err != nil {
		return CrewAssignment{}, err
	}
	if current.Reschedule == nil {
		return CrewAssignment{}, fmt.Errorf("%w: no reschedule request", ErrWrongState)
	}
	if !current.Reschedule.shows(seen) {
		return CrewAssignment{}, errRescheduleChanged
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := current.Reschedule.lock(ctx, tx, id); err != nil {
			return err
		}
		if !accept {
			if _, err := tx.ExecContext(ctx, `UPDATE crew_assignments SET reschedule_requested_at = NULL WHERE id = ?`, id); err != nil {
				return fmt.Errorf("dismiss crew reschedule: %w", err)
			}
			return nil
		}
		now := s.timestamp()
		accepted := CrewDates{StartsOn: current.Reschedule.StartsOn, EndsOn: current.Reschedule.EndsOn}
		if err := moveCrewDates(ctx, tx, id, accepted, now); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx,
			`UPDATE crew_assignments SET starts_on = ?, ends_on = ?,
			 reschedule_requested_at = NULL, confirmed_at = NULL, confirmed_by = ''
			 WHERE id = ?`, accepted.StartsOn, accepted.EndsOn, id)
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
