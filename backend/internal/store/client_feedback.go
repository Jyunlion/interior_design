package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	FeedbackEditDays = 7

	maxFeedbackCommentRunes = 500
	maxFeedbackNameRunes    = 30
)

type ClientFeedbackInput struct {
	Rating        int    `json:"rating"`
	Comment       string `json:"comment"`
	DisplayName   string `json:"displayName"`
	ConsentPhotos bool   `json:"consentPhotos"`
	ConsentQuote  bool   `json:"consentQuote"`
}

type ClientFeedback struct {
	ID            int64     `json:"id"`
	CaseID        int64     `json:"caseId"`
	Rating        int       `json:"rating"`
	Comment       string    `json:"comment"`
	DisplayName   string    `json:"displayName"`
	ConsentPhotos bool      `json:"consentPhotos"`
	ConsentQuote  bool      `json:"consentQuote"`
	SubmittedAt   time.Time `json:"submittedAt"`
	UpdatedAt     time.Time `json:"updatedAt"`
}

type StudioFeedback struct {
	ClientFeedback
	CaseName     string `json:"caseName"`
	CaseArchived bool   `json:"caseArchived"`
}

func (feedback ClientFeedback) EditableUntil() time.Time {
	return feedback.SubmittedAt.AddDate(0, 0, FeedbackEditDays)
}

func (feedback ClientFeedback) EditableAt(now time.Time) bool {
	return now.Before(feedback.EditableUntil())
}

func (input ClientFeedbackInput) normalized() (ClientFeedbackInput, error) {
	input.Comment = strings.TrimSpace(input.Comment)
	input.DisplayName = strings.TrimSpace(input.DisplayName)
	if input.Rating < 1 || input.Rating > 5 {
		return input, fmt.Errorf("%w: rating must be 1 to 5", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Comment) > maxFeedbackCommentRunes {
		return input, fmt.Errorf("%w: feedback comment is too long", ErrInvalid)
	}
	if utf8.RuneCountInString(input.DisplayName) > maxFeedbackNameRunes {
		return input, fmt.Errorf("%w: feedback display name is too long", ErrInvalid)
	}
	return input, nil
}

const clientFeedbackColumns = `f.id, f.case_id, f.rating, f.comment, f.display_name, f.consent_photos, f.consent_quote, f.submitted_at, f.updated_at`

func scanClientFeedback(row rowScanner, extra ...any) (ClientFeedback, error) {
	var feedback ClientFeedback
	var submittedAt, updatedAt string
	dest := append([]any{&feedback.ID, &feedback.CaseID, &feedback.Rating, &feedback.Comment, &feedback.DisplayName,
		&feedback.ConsentPhotos, &feedback.ConsentQuote, &submittedAt, &updatedAt}, extra...)
	if err := row.Scan(dest...); err != nil {
		return ClientFeedback{}, err
	}
	feedback.SubmittedAt = mustParseTime(submittedAt)
	feedback.UpdatedAt = mustParseTime(updatedAt)
	return feedback, nil
}

func (s *Store) CaseFeedback(ctx context.Context, caseID int64) (*ClientFeedback, error) {
	feedback, err := scanClientFeedback(s.db.QueryRowContext(ctx, `SELECT `+clientFeedbackColumns+` FROM client_feedback f WHERE f.case_id = ?`, caseID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load client feedback: %w", err)
	}
	return &feedback, nil
}

func (s *Store) listClientFeedback(ctx context.Context, scope caseScope) (byCase[ClientFeedback], error) {
	where, args := scope.filter("f.case_id")
	list := []ClientFeedback{}
	err := eachRow(ctx, s.db, "client feedback", `SELECT `+clientFeedbackColumns+` FROM client_feedback f WHERE `+where+` ORDER BY f.id`, args,
		func(row rowScanner) error {
			feedback, err := scanClientFeedback(row)
			if err == nil {
				list = append(list, feedback)
			}
			return err
		})
	return groupByCase(list, func(feedback ClientFeedback) int64 { return feedback.CaseID }), err
}

func (s *Store) ListStudioFeedback(ctx context.Context) ([]StudioFeedback, error) {
	list := []StudioFeedback{}
	err := eachRow(ctx, s.db, "studio feedback",
		`SELECT `+clientFeedbackColumns+`, c.name, c.archived_at IS NOT NULL FROM client_feedback f JOIN `+realCases+` c ON c.id = f.case_id ORDER BY f.submitted_at DESC, f.id DESC`, nil,
		func(row rowScanner) error {
			var item StudioFeedback
			feedback, err := scanClientFeedback(row, &item.CaseName, &item.CaseArchived)
			if err == nil {
				item.ClientFeedback = feedback
				list = append(list, item)
			}
			return err
		})
	return list, err
}

func (s *Store) SubmitClientFeedback(ctx context.Context, caseID int64, input ClientFeedbackInput) (ClientFeedback, error) {
	input, err := input.normalized()
	if err != nil {
		return ClientFeedback{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		var accepted bool
		if err := tx.QueryRowContext(ctx, `SELECT accepted_at IS NOT NULL FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&accepted); err != nil {
			return notFoundIfNoRows(err)
		}
		if !accepted {
			return fmt.Errorf("%w: feedback opens after acceptance", ErrWrongState)
		}
		now := s.timestamp()
		var submittedAt string
		err := tx.QueryRowContext(ctx, `SELECT submitted_at FROM client_feedback WHERE case_id = ?`, caseID).Scan(&submittedAt)
		switch {
		case errors.Is(err, sql.ErrNoRows):
			if _, err := tx.ExecContext(ctx,
				`INSERT INTO client_feedback (case_id, rating, comment, display_name, consent_photos, consent_finish_photos, consent_quote, submitted_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				caseID, input.Rating, input.Comment, input.DisplayName, input.ConsentPhotos, input.ConsentPhotos, input.ConsentQuote, now, now); err != nil {
				return fmt.Errorf("insert client feedback: %w", err)
			}
		case err != nil:
			return fmt.Errorf("load client feedback: %w", err)
		default:
			if !(ClientFeedback{SubmittedAt: mustParseTime(submittedAt)}).EditableAt(s.Now()) {
				return fmt.Errorf("%w: feedback can no longer be edited", ErrWrongState)
			}
			if _, err := tx.ExecContext(ctx,
				`UPDATE client_feedback SET rating = ?, comment = ?, display_name = ?, consent_photos = ?, consent_finish_photos = ?, consent_quote = ?, updated_at = ? WHERE case_id = ?`,
				input.Rating, input.Comment, input.DisplayName, input.ConsentPhotos, input.ConsentPhotos, input.ConsentQuote, now, caseID); err != nil {
				return fmt.Errorf("update client feedback: %w", err)
			}
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return ClientFeedback{}, err
	}
	feedback, err := s.CaseFeedback(ctx, caseID)
	if err != nil || feedback == nil {
		return ClientFeedback{}, err
	}
	return *feedback, nil
}

func (s *Store) FeedbackReminder(ctx context.Context, caseID int64) (SelectionsReminder, error) {
	var reminder SelectionsReminder
	var remindedAt sql.NullString
	err := s.db.QueryRowContext(ctx, `SELECT feedback_reminded_at, feedback_remind_count FROM cases WHERE id = ?`, caseID).Scan(&remindedAt, &reminder.RemindCount)
	if err != nil {
		return SelectionsReminder{}, notFoundIfNoRows(err)
	}
	reminder.LastRemindedAt = parseTime(remindedAt)
	return reminder, nil
}

func (s *Store) RecordFeedbackReminder(ctx context.Context, caseID int64) (SelectionsReminder, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		var accepted, submitted bool
		if err := tx.QueryRowContext(ctx,
			`SELECT accepted_at IS NOT NULL, EXISTS (SELECT 1 FROM client_feedback WHERE case_id = cases.id) FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&accepted, &submitted); err != nil {
			return notFoundIfNoRows(err)
		}
		if !accepted || submitted {
			return fmt.Errorf("%w: feedback is not waiting for the client", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE cases SET feedback_reminded_at = ?, feedback_remind_count = feedback_remind_count + 1 WHERE id = ?`, s.timestamp(), caseID); err != nil {
			return fmt.Errorf("record feedback reminder: %w", err)
		}
		return nil
	})
	if err != nil {
		return SelectionsReminder{}, err
	}
	return s.FeedbackReminder(ctx, caseID)
}
