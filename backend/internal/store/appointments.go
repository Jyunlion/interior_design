package store

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxAppointmentTitleRunes = 100
	maxAppointmentPlaceRunes = 200
	maxAppointmentNoteRunes  = 500
	appointmentTimeLayout    = "15:04"
)

type AppointmentInput struct {
	StartsOn string `json:"startsOn"`
	StartsAt string `json:"startsAt"`
	Title    string `json:"title"`
	Place    string `json:"place"`
	Note     string `json:"note"`
	Agreed   bool   `json:"agreed"`
}

type Appointment struct {
	ID          int64             `json:"id"`
	CaseID      int64             `json:"caseId"`
	IntakeID    int64             `json:"intakeId,omitempty"`
	CaseName    string            `json:"caseName"`
	CaseAddress string            `json:"-"`
	IntakePhone string            `json:"-"`
	StartsOn    string            `json:"startsOn"`
	StartsAt    string            `json:"startsAt"`
	Title       string            `json:"title"`
	Place       string            `json:"place"`
	Note        string            `json:"note"`
	Agreed      bool              `json:"agreed"`
	Prospect    bool              `json:"prospect,omitempty"`
	Moving      bool              `json:"moving,omitempty"`
	Reply       *AppointmentReply `json:"reply"`
	SentAt      *time.Time        `json:"sentAt,omitempty"`
	SendUnknown bool              `json:"sendUnknown,omitempty"`
	SeenAt      *time.Time        `json:"seenAt,omitempty"`
	CreatedAt   time.Time         `json:"createdAt"`

	changed bool
}

func (a Appointment) Fingerprint() string {
	return textFingerprint(fmt.Sprintf("%q %q %q %q %q", a.StartsOn, a.StartsAt, a.Title, a.Place, a.Note))
}

func (a Appointment) shownAs(seen []string) bool {
	if len(seen) == 0 {
		return !a.changed
	}
	return slices.Contains(seen, a.Fingerprint())
}

func (input AppointmentInput) normalized() (AppointmentInput, error) {
	input.StartsOn = strings.TrimSpace(input.StartsOn)
	input.StartsAt = strings.TrimSpace(input.StartsAt)
	input.Title = strings.TrimSpace(input.Title)
	input.Place = strings.TrimSpace(input.Place)
	input.Note = strings.TrimSpace(input.Note)
	if err := checkAppointmentTime(input.StartsOn, input.StartsAt); err != nil {
		return input, err
	}
	if input.Title == "" {
		return input, fmt.Errorf("%w: appointment title is required", ErrInvalid)
	}
	limits := []struct {
		value, field string
		max          int
	}{
		{input.Title, "title", maxAppointmentTitleRunes},
		{input.Place, "place", maxAppointmentPlaceRunes},
		{input.Note, "note", maxAppointmentNoteRunes},
	}
	for _, limit := range limits {
		if utf8.RuneCountInString(limit.value) > limit.max {
			return input, fmt.Errorf("%w: appointment %s is too long", ErrInvalid, limit.field)
		}
	}
	return input, nil
}

func checkAppointmentTime(startsOn, startsAt string) error {
	if _, err := time.Parse(time.DateOnly, startsOn); err != nil {
		return fmt.Errorf("%w: appointment date must be YYYY-MM-DD", ErrInvalid)
	}
	if startsAt == "" {
		return nil
	}
	if _, err := time.Parse(appointmentTimeLayout, startsAt); err != nil {
		return fmt.Errorf("%w: appointment time must be HH:MM", ErrInvalid)
	}
	return nil
}

const appointmentColumns = `a.id, a.case_id, c.name, c.address, a.starts_on, a.starts_at, a.title, a.place, a.note, a.created_at,
	a.reply_status, a.reply_by, a.reply_at, a.reply_starts_on, a.reply_starts_at, a.reply_message, a.content_changed_at IS NOT NULL, a.agreed, a.move_told_at IS NOT NULL, a.sent_at, a.sent_at IS NULL AND NOT a.sends_tracked,
	(SELECT MAX(l.last_opened_at) FROM share_links l WHERE l.kind = '` + string(ShareProgress) + `' AND l.target_id = a.case_id AND l.revoked_at IS NULL AND l.last_opened_at >= COALESCE(a.content_changed_at, a.created_at)), ` + unsignedCase

const appointmentOrder = ` ORDER BY a.starts_on, a.starts_at, a.id`

func scanAppointment(row interface{ Scan(...any) error }) (Appointment, error) {
	var appointment Appointment
	var createdAt string
	var reply AppointmentReply
	var repliedAt, sentAt, seenAt sql.NullString
	if err := row.Scan(&appointment.ID, &appointment.CaseID, &appointment.CaseName, &appointment.CaseAddress, &appointment.StartsOn,
		&appointment.StartsAt, &appointment.Title, &appointment.Place, &appointment.Note, &createdAt,
		&reply.Status, &reply.By, &repliedAt, &reply.StartsOn, &reply.StartsAt, &reply.Message, &appointment.changed, &appointment.Agreed, &appointment.Moving, &sentAt, &appointment.SendUnknown, &seenAt, &appointment.Prospect); err != nil {
		return Appointment{}, err
	}
	appointment.CreatedAt = mustParseTime(createdAt)
	appointment.SentAt, appointment.SeenAt = parseTime(sentAt), parseTime(seenAt)
	if at := parseTime(repliedAt); at != nil && reply.Status != "" {
		reply.At = *at
		appointment.Reply = &reply
	}
	return appointment, nil
}

func (s *Store) queryAppointments(ctx context.Context, where string, args ...any) ([]Appointment, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+appointmentColumns+` FROM case_appointments a JOIN cases c ON c.id = a.case_id WHERE `+where+appointmentOrder, args...)
	if err != nil {
		return nil, fmt.Errorf("list appointments: %w", err)
	}
	defer func() { _ = rows.Close() }()
	appointments := []Appointment{}
	for rows.Next() {
		appointment, err := scanAppointment(rows)
		if err != nil {
			return nil, fmt.Errorf("scan appointment: %w", err)
		}
		appointments = append(appointments, appointment)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate appointments: %w", err)
	}
	return appointments, nil
}

func (s *Store) ListAppointments(ctx context.Context, caseID int64) ([]Appointment, error) {
	return listOfCase(ctx, s, caseID, s.listAppointments)
}

func (s *Store) listAppointments(ctx context.Context, scope caseScope) (byCase[Appointment], error) {
	where, args := scope.filter("a.case_id")
	appointments, err := s.queryAppointments(ctx, where, args...)
	return groupByCase(appointments, func(appointment Appointment) int64 { return appointment.CaseID }), err
}

func (s *Store) UpcomingAppointments(ctx context.Context, caseID int64) ([]Appointment, error) {
	today := s.Now().In(domain.Taipei).Format(time.DateOnly)
	return s.queryAppointments(ctx, `a.case_id = ? AND a.starts_on >= ?`, caseID, today)
}

func (s *Store) UpcomingCaseAppointment(ctx context.Context, caseID, id int64) (Appointment, error) {
	today := s.Now().In(domain.Taipei).Format(time.DateOnly)
	appointments, err := s.queryAppointments(ctx, `a.case_id = ? AND a.id = ? AND a.starts_on >= ?`, caseID, id, today)
	if err != nil {
		return Appointment{}, err
	}
	if len(appointments) == 0 {
		return Appointment{}, ErrNotFound
	}
	return appointments[0], nil
}

func (s *Store) ListAppointmentsBetween(ctx context.Context, from, to string) ([]Appointment, error) {
	for _, day := range []string{from, to} {
		if _, err := time.Parse(time.DateOnly, day); err != nil {
			return nil, fmt.Errorf("%w: from and to must be YYYY-MM-DD", ErrInvalid)
		}
	}
	return s.queryAppointments(ctx, `NOT c.is_sample AND c.archived_at IS NULL AND a.starts_on >= ? AND a.starts_on <= ?`, from, to)
}

func (s *Store) getAppointment(ctx context.Context, id int64) (Appointment, error) {
	appointment, err := scanAppointment(s.db.QueryRowContext(ctx,
		`SELECT `+appointmentColumns+` FROM case_appointments a JOIN cases c ON c.id = a.case_id WHERE a.id = ?`, id))
	if err != nil {
		return Appointment{}, notFoundIfNoRows(err)
	}
	return appointment, nil
}

func (s *Store) CreateAppointment(ctx context.Context, caseID int64, input AppointmentInput) (Appointment, error) {
	input, err := input.normalized()
	if err != nil {
		return Appointment{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO case_appointments (case_id, starts_on, starts_at, title, place, note, agreed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			caseID, input.StartsOn, input.StartsAt, input.Title, input.Place, input.Note, input.Agreed, s.timestamp()).Scan(&id); err != nil {
			return fmt.Errorf("insert appointment: %w", err)
		}
		_, err := ensureShareLink(ctx, tx, caseID, ShareProgress, caseID, s.timestamp())
		return err
	})
	if err != nil {
		return Appointment{}, err
	}
	return s.getAppointment(ctx, id)
}

func (s *Store) UpdateAppointment(ctx context.Context, id int64, input AppointmentInput) (Appointment, error) {
	input, err := input.normalized()
	if err != nil {
		return Appointment{}, err
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE case_appointments SET starts_on = ?, starts_at = ?, title = ?, place = ?, note = ?,
		 agreed = ? AND (reply_status = '' OR starts_on <> ? OR starts_at <> ?),
		 reply_status = CASE WHEN starts_on = ? AND starts_at = ? THEN reply_status ELSE '' END,
		 reply_at = CASE WHEN starts_on = ? AND starts_at = ? THEN reply_at END,
		 move_told_at = CASE WHEN starts_on = ? AND starts_at = ? AND NOT CAST(? AS BOOLEAN) THEN move_told_at END,
		 content_changed_at = CASE WHEN (starts_on, starts_at, title, place, note) = (?, ?, ?, ?, ?) THEN content_changed_at ELSE ? END,
		 sent_at = CASE WHEN starts_on = ? AND starts_at = ? THEN sent_at END,
		 sends_tracked = sends_tracked OR starts_on <> ? OR starts_at <> ?
		 WHERE id = ?`,
		input.StartsOn, input.StartsAt, input.Title, input.Place, input.Note,
		input.Agreed, input.StartsOn, input.StartsAt,
		input.StartsOn, input.StartsAt, input.StartsOn, input.StartsAt,
		input.StartsOn, input.StartsAt, input.Agreed,
		input.StartsOn, input.StartsAt, input.Title, input.Place, input.Note, s.timestamp(),
		input.StartsOn, input.StartsAt, input.StartsOn, input.StartsAt, id)
	if err != nil {
		return Appointment{}, fmt.Errorf("update appointment: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return Appointment{}, ErrNotFound
	}
	return s.getAppointment(ctx, id)
}

func (s *Store) RecordAppointmentSent(ctx context.Context, id int64) (Appointment, error) {
	return s.changeAppointment(ctx, id, func(tx *Tx, current Appointment) {
		now := s.timestamp()
		tx.later(`UPDATE case_appointments SET sent_at = ? WHERE id = ?`, now, id)
		tx.later(`UPDATE share_links SET sent_at = ? WHERE kind = ? AND target_id = ? AND revoked_at IS NULL`, now, ShareProgress, current.CaseID)
	})
}

func (s *Store) TakeBackAppointmentSent(ctx context.Context, id int64) (Appointment, error) {
	return s.changeAppointment(ctx, id, func(tx *Tx, _ Appointment) {
		tx.later(`UPDATE case_appointments SET sent_at = NULL, sends_tracked = TRUE WHERE id = ?`, id)
	})
}

func (s *Store) changeAppointment(ctx context.Context, id int64, change func(tx *Tx, current Appointment)) (Appointment, error) {
	current, err := s.getAppointment(ctx, id)
	if err != nil {
		return Appointment{}, err
	}
	if err := s.inTx(ctx, func(tx *Tx) error {
		change(tx, current)
		return nil
	}); err != nil {
		return Appointment{}, err
	}
	return s.getAppointment(ctx, id)
}

func (s *Store) DeleteAppointment(ctx context.Context, id int64) error {
	result, err := s.db.ExecContext(ctx, `DELETE FROM case_appointments WHERE id = ?`, id)
	if err != nil {
		return fmt.Errorf("delete appointment: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}
