package store

import (
	"context"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type AppointmentReplyStatus string

const (
	AppointmentReplyOK         AppointmentReplyStatus = "ok"
	AppointmentReplyReschedule AppointmentReplyStatus = "reschedule"

	maxAppointmentReplyMessageRunes = 100
)

type AppointmentReplyInput struct {
	Name     string                 `json:"name"`
	Status   AppointmentReplyStatus `json:"status"`
	StartsOn string                 `json:"startsOn"`
	StartsAt string                 `json:"startsAt"`
	Message  string                 `json:"message"`
	Seen     []string               `json:"seen"`
}

type AppointmentReply struct {
	Status   AppointmentReplyStatus `json:"status"`
	By       string                 `json:"by"`
	At       time.Time              `json:"at"`
	StartsOn string                 `json:"startsOn"`
	StartsAt string                 `json:"startsAt"`
	Message  string                 `json:"message"`
}

func (s *Store) normalizedAppointmentReply(input AppointmentReplyInput) (AppointmentReplyInput, error) {
	input.StartsOn = strings.TrimSpace(input.StartsOn)
	input.StartsAt = strings.TrimSpace(input.StartsAt)
	input.Message = strings.TrimSpace(input.Message)
	var err error
	if input.Name, err = signerName(input.Name); err != nil {
		return input, err
	}
	if utf8.RuneCountInString(input.Message) > maxAppointmentReplyMessageRunes {
		return input, fmt.Errorf("%w: appointment reply message is too long", ErrInvalid)
	}
	switch input.Status {
	case AppointmentReplyOK:
		input.StartsOn, input.StartsAt = "", ""
		return input, nil
	case AppointmentReplyReschedule:
	default:
		return input, fmt.Errorf("%w: appointment reply status is invalid", ErrInvalid)
	}
	if _, err := time.Parse(time.DateOnly, input.StartsOn); err != nil {
		return input, fmt.Errorf("%w: preferred appointment date must be YYYY-MM-DD", ErrInvalid)
	}
	if input.StartsOn < s.Now().In(domain.Taipei).Format(time.DateOnly) {
		return input, fmt.Errorf("%w: preferred appointment date is in the past", ErrInvalid)
	}
	if input.StartsAt != "" {
		if _, err := time.Parse(appointmentTimeLayout, input.StartsAt); err != nil {
			return input, fmt.Errorf("%w: appointment time must be HH:MM", ErrInvalid)
		}
	}
	return input, nil
}

func (s *Store) ReplyAppointment(ctx context.Context, caseID, id int64, input AppointmentReplyInput) (Appointment, error) {
	current, err := s.getAppointment(ctx, id)
	if err != nil {
		return Appointment{}, err
	}
	if current.CaseID != caseID {
		return Appointment{}, ErrNotFound
	}
	if current.StartsOn < s.Now().In(domain.Taipei).Format(time.DateOnly) {
		return Appointment{}, fmt.Errorf("%w: appointment is over", ErrWrongState)
	}
	input, err = s.normalizedAppointmentReply(input)
	if err != nil {
		return Appointment{}, err
	}
	if input.Status == AppointmentReplyOK && (current.Moving || !current.shownAs(input.Seen)) {
		return Appointment{}, fmt.Errorf("%w: shared content differs from the page", ErrContentChanged)
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		result, err := tx.ExecContext(ctx,
			`UPDATE case_appointments SET agreed = FALSE, reply_status = ?, reply_by = ?, reply_at = ?, reply_starts_on = ?, reply_starts_at = ?, reply_message = ?
			 WHERE id = ? AND (starts_on, starts_at, title, place, note) = (?, ?, ?, ?, ?)`,
			input.Status, input.Name, now, input.StartsOn, input.StartsAt, input.Message, id,
			current.StartsOn, current.StartsAt, current.Title, current.Place, current.Note)
		if err != nil {
			return fmt.Errorf("reply appointment: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return fmt.Errorf("%w: shared content differs from the page", ErrContentChanged)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return Appointment{}, err
	}
	return s.getAppointment(ctx, id)
}

type AppointmentWish struct {
	StartsOn string `json:"startsOn"`
	StartsAt string `json:"startsAt"`
}

var errAppointmentWishChanged = fmt.Errorf("%w: the client asked for another time since the page was opened", ErrContentChanged)

func (s *Store) ResolveAppointmentReschedule(ctx context.Context, id int64, accept bool, seen *AppointmentWish) (Appointment, error) {
	current, err := s.getAppointment(ctx, id)
	if err != nil {
		return Appointment{}, err
	}
	if current.Reply == nil || current.Reply.Status != AppointmentReplyReschedule {
		return Appointment{}, fmt.Errorf("%w: no appointment reschedule request", ErrWrongState)
	}
	wish := AppointmentWish{StartsOn: current.Reply.StartsOn, StartsAt: current.Reply.StartsAt}
	if seen != nil && *seen != wish {
		return Appointment{}, errAppointmentWishChanged
	}
	const unchanged = ` WHERE id = ? AND reply_status = ? AND reply_starts_on = ? AND reply_starts_at = ?`
	query, args := `UPDATE case_appointments SET reply_status = '', reply_at = NULL`+unchanged, []any{id, AppointmentReplyReschedule, wish.StartsOn, wish.StartsAt}
	if accept {
		args = append([]any{s.timestamp()}, args...)
		query = `UPDATE case_appointments SET starts_on = reply_starts_on,
		 starts_at = CASE WHEN reply_starts_at = '' THEN starts_at ELSE reply_starts_at END,
		 reply_status = '', reply_at = NULL, move_told_at = NULL, sent_at = NULL, sends_tracked = TRUE, content_changed_at = ?` + unchanged
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		result, err := tx.ExecContext(ctx, query, args...)
		if err != nil {
			return fmt.Errorf("resolve appointment reschedule: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return errAppointmentWishChanged
		}
		return touchCase(ctx, tx, current.CaseID, s.timestamp())
	})
	if err != nil {
		return Appointment{}, err
	}
	return s.getAppointment(ctx, id)
}
