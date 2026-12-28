package store

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"
	"time"
)

type MeetingStatus string

const (
	MeetingDraft     MeetingStatus = "draft"
	MeetingSent      MeetingStatus = "sent"
	MeetingConfirmed MeetingStatus = "confirmed"
)

const (
	maxMeetingTitle = 200
	maxMeetingBody  = 5000
)

type MeetingInput struct {
	HeldOn    string `json:"heldOn"`
	Title     string `json:"title"`
	Attendees string `json:"attendees"`
	Body      string `json:"body"`
}

type MeetingNote struct {
	ID          int64         `json:"id"`
	CaseID      int64         `json:"caseId"`
	HeldOn      string        `json:"heldOn"`
	Title       string        `json:"title"`
	Attendees   string        `json:"attendees"`
	Body        string        `json:"body"`
	Status      MeetingStatus `json:"status"`
	CreatedAt   time.Time     `json:"createdAt"`
	SentAt      *time.Time    `json:"sentAt"`
	ConfirmedAt *time.Time    `json:"confirmedAt"`
	ConfirmedBy string        `json:"confirmedBy"`
	ShareToken  string        `json:"shareToken"`

	LastRemindedAt *time.Time `json:"lastRemindedAt,omitempty"`
	RemindCount    int        `json:"remindCount,omitempty"`
}

func (input MeetingInput) normalized() (MeetingInput, error) {
	input.HeldOn = strings.TrimSpace(input.HeldOn)
	input.Title = strings.TrimSpace(input.Title)
	input.Attendees = strings.TrimSpace(input.Attendees)
	input.Body = strings.TrimSpace(input.Body)
	if _, err := time.Parse(time.DateOnly, input.HeldOn); err != nil {
		return input, fmt.Errorf("%w: meeting date must be YYYY-MM-DD", ErrInvalid)
	}
	if input.Title == "" || input.Body == "" {
		return input, fmt.Errorf("%w: meeting title and decisions are required", ErrInvalid)
	}
	if len([]rune(input.Title)) > maxMeetingTitle || len([]rune(input.Attendees)) > maxMeetingTitle || len([]rune(input.Body)) > maxMeetingBody {
		return input, fmt.Errorf("%w: meeting note is too long", ErrInvalid)
	}
	return input, nil
}

const meetingColumns = `id, case_id, held_on, title, attendees, body, status, created_at, sent_at, confirmed_at, confirmed_by, last_reminded_at, remind_count`

func scanMeeting(row interface{ Scan(...any) error }) (MeetingNote, error) {
	var note MeetingNote
	var createdAt string
	var sentAt, confirmedAt, remindedAt sql.NullString
	err := row.Scan(&note.ID, &note.CaseID, &note.HeldOn, &note.Title, &note.Attendees, &note.Body, &note.Status,
		&createdAt, &sentAt, &confirmedAt, &note.ConfirmedBy, &remindedAt, &note.RemindCount)
	if err != nil {
		return MeetingNote{}, err
	}
	note.CreatedAt = mustParseTime(createdAt)
	note.SentAt = parseTime(sentAt)
	note.ConfirmedAt = parseTime(confirmedAt)
	note.LastRemindedAt = parseTime(remindedAt)
	return note, nil
}

func (s *Store) ListMeetings(ctx context.Context, caseID int64) ([]MeetingNote, error) {
	return listOfCase(ctx, s, caseID, s.listMeetings)
}

func (s *Store) listMeetings(ctx context.Context, scope caseScope) (byCase[MeetingNote], error) {
	where, args := scope.filter("case_id")
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+meetingColumns+` FROM meeting_notes WHERE `+where+` ORDER BY held_on DESC, id DESC`, args...)
	if err != nil {
		return nil, fmt.Errorf("list meetings: %w", err)
	}
	defer func() { _ = rows.Close() }()
	notes := []MeetingNote{}
	for rows.Next() {
		note, err := scanMeeting(rows)
		if err != nil {
			return nil, fmt.Errorf("scan meeting: %w", err)
		}
		notes = append(notes, note)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate meetings: %w", err)
	}
	if slices.ContainsFunc(notes, func(note MeetingNote) bool { return note.Status == MeetingSent }) {
		tokens, err := activeShareTokensForCase(ctx, s.db, ShareMeeting, scope)
		if err != nil {
			return nil, err
		}
		for i := range notes {
			if notes[i].Status == MeetingSent {
				notes[i].ShareToken = tokens[notes[i].ID]
			}
		}
	}
	return groupByCase(notes, func(note MeetingNote) int64 { return note.CaseID }), nil
}

func (s *Store) GetMeeting(ctx context.Context, id int64) (MeetingNote, error) {
	note, err := scanMeeting(s.db.QueryRowContext(ctx, `SELECT `+meetingColumns+` FROM meeting_notes WHERE id = ?`, id))
	if err != nil {
		return MeetingNote{}, notFoundIfNoRows(err)
	}
	if note.Status == MeetingSent {
		note.ShareToken = activeShareToken(ctx, s.db, ShareMeeting, id)
	}
	return note, nil
}

func (s *Store) CreateMeeting(ctx context.Context, caseID int64, input MeetingInput) (MeetingNote, error) {
	input, err := input.normalized()
	if err != nil {
		return MeetingNote{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		id, err = insertMeeting(ctx, tx, caseID, input, s.timestamp())
		return err
	})
	if err != nil {
		return MeetingNote{}, err
	}
	return answer(s, MeetingNote{ID: id}, func() (MeetingNote, error) { return s.GetMeeting(ctx, id) })
}

func insertMeeting(ctx context.Context, tx *Tx, caseID int64, input MeetingInput, now string) (int64, error) {
	var id int64
	err := tx.QueryRowContext(ctx,
		`INSERT INTO meeting_notes (case_id, held_on, title, attendees, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		caseID, input.HeldOn, input.Title, input.Attendees, input.Body, MeetingDraft, now).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("insert meeting: %w", err)
	}
	return id, touchCase(ctx, tx, caseID, now)
}

func meetingState(ctx context.Context, tx *Tx, id int64) (int64, MeetingStatus, error) {
	var caseID int64
	var status MeetingStatus
	err := tx.QueryRowContext(ctx, `SELECT case_id, status FROM meeting_notes WHERE id = ? FOR UPDATE`, id).Scan(&caseID, &status)
	if err != nil {
		return 0, "", notFoundIfNoRows(err)
	}
	return caseID, status, nil
}

func (s *Store) UpdateMeeting(ctx context.Context, id int64, input MeetingInput) (MeetingNote, error) {
	input, err := input.normalized()
	if err != nil {
		return MeetingNote{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, status, err := meetingState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status == MeetingConfirmed {
			return fmt.Errorf("%w: a confirmed meeting note cannot be edited", ErrWrongState)
		}
		now := s.timestamp()
		if err := revokeShareLinks(ctx, tx, ShareMeeting, id, now); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx,
			`UPDATE meeting_notes SET held_on = ?, title = ?, attendees = ?, body = ?, status = ?, sent_at = NULL, last_reminded_at = NULL, remind_count = 0 WHERE id = ?`,
			input.HeldOn, input.Title, input.Attendees, input.Body, MeetingDraft, id)
		if err != nil {
			return fmt.Errorf("update meeting: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return MeetingNote{}, err
	}
	return s.GetMeeting(ctx, id)
}

func (s *Store) SendMeeting(ctx context.Context, id int64) (MeetingNote, error) {
	var token string
	err := s.inTx(ctx, func(tx *Tx) error {
		caseID, status, err := meetingState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status == MeetingConfirmed {
			return fmt.Errorf("%w: meeting note is already confirmed", ErrWrongState)
		}
		now := s.timestamp()
		if status == MeetingDraft {
			tx.later(`UPDATE meeting_notes SET status = ?, sent_at = ? WHERE id = ?`, MeetingSent, now, id)
		}
		if token, err = ensureShareLink(ctx, tx, caseID, ShareMeeting, id, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return MeetingNote{}, err
	}
	return answer(s, MeetingNote{ID: id, ShareToken: token}, func() (MeetingNote, error) { return s.GetMeeting(ctx, id) })
}

func (s *Store) ConfirmMeeting(ctx context.Context, id int64, by Requester) (MeetingNote, error) {
	name, err := signerName(by.Name)
	if err != nil {
		return MeetingNote{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, status, err := meetingState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status != MeetingSent {
			return fmt.Errorf("%w: meeting note is not awaiting confirmation", ErrWrongState)
		}
		now := s.timestamp()
		tx.later(`UPDATE meeting_notes SET status = ?, confirmed_at = ?, confirmed_by = ?, confirmed_ip = ?, confirmed_user_agent = ? WHERE id = ?`,
			MeetingConfirmed, now, name, by.IP, by.UserAgent, id)
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return MeetingNote{}, err
	}
	return answer(s, MeetingNote{ID: id}, func() (MeetingNote, error) { return s.GetMeeting(ctx, id) })
}

func (s *Store) DeleteMeeting(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		caseID, status, err := meetingState(ctx, tx, id)
		if err != nil {
			return err
		}
		if status == MeetingConfirmed {
			return fmt.Errorf("%w: a confirmed meeting note cannot be deleted", ErrWrongState)
		}
		now := s.timestamp()
		if err := revokeShareLinks(ctx, tx, ShareMeeting, id, now); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM meeting_notes WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete meeting: %w", err)
		}
		return touchCase(ctx, tx, caseID, now)
	})
}
