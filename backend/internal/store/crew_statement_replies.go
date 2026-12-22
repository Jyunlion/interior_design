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

type CrewStatementReplyStatus string

const (
	CrewStatementOK       CrewStatementReplyStatus = "ok"
	CrewStatementQuestion CrewStatementReplyStatus = "question"
)

const (
	maxCrewStatementNoteRunes = 300
	keptCrewStatementReplies  = 50
)

type CrewStatementReplyInput struct {
	Status CrewStatementReplyStatus `json:"status"`
	Note   string                   `json:"note"`
	Name   string                   `json:"name"`
	Seen   []string                 `json:"seen"`
}

type CrewStatementReply struct {
	Status      CrewStatementReplyStatus `json:"status"`
	Note        string                   `json:"note"`
	By          string                   `json:"by"`
	RepliedAt   time.Time                `json:"repliedAt"`
	PaidTotal   int64                    `json:"paidTotal"`
	UnpaidTotal int64                    `json:"unpaidTotal"`
}

type CrewStatementOpens struct {
	FirstOpenedAt *time.Time `json:"firstOpenedAt"`
	LastOpenedAt  *time.Time `json:"lastOpenedAt"`
	OpenCount     int        `json:"openCount"`
}

func (input CrewStatementReplyInput) normalized() (CrewStatementReplyInput, error) {
	input.Name = strings.Join(strings.Fields(input.Name), " ")
	input.Note = strings.TrimSpace(input.Note)
	if input.Status != CrewStatementOK && input.Status != CrewStatementQuestion {
		return input, fmt.Errorf("%w: statement reply must be ok or question", ErrInvalid)
	}
	var err error
	if input.Name, err = signerName(input.Name); err != nil {
		return input, err
	}
	if input.Status == CrewStatementQuestion && input.Note == "" {
		return input, fmt.Errorf("%w: statement question needs a note", ErrInvalid)
	}
	if utf8.RuneCountInString(input.Note) > maxCrewStatementNoteRunes {
		return input, fmt.Errorf("%w: statement note is too long", ErrInvalid)
	}
	return input, nil
}

func (s *Store) ReplyCrewStatement(ctx context.Context, token string, input CrewStatementReplyInput) (CrewStatementReply, error) {
	input, err := input.normalized()
	if err != nil {
		return CrewStatementReply{}, err
	}
	contactID, err := s.CrewContactIDByStatementToken(ctx, token)
	if err != nil {
		return CrewStatementReply{}, err
	}
	statement, err := s.CrewStatementByToken(ctx, token)
	if err != nil {
		return CrewStatementReply{}, err
	}
	if input.Status == CrewStatementOK {
		if err := ensureSeen(input.Seen, statement.Fingerprint, statement.baseline); err != nil {
			return CrewStatementReply{}, err
		}
	}
	reply := CrewStatementReply{
		Status: input.Status, Note: input.Note, By: input.Name, RepliedAt: s.Now().UTC().Truncate(time.Second),
		PaidTotal: statement.PaidTotal, UnpaidTotal: statement.UnpaidTotal,
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO crew_statement_replies (crew_contact_id, status, note, replied_by, paid_total, unpaid_total, replied_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`,
			contactID, reply.Status, reply.Note, reply.By, reply.PaidTotal, reply.UnpaidTotal, formatTime(reply.RepliedAt)); err != nil {
			return fmt.Errorf("insert crew statement reply: %w", err)
		}
		if _, err := tx.ExecContext(ctx,
			`DELETE FROM crew_statement_replies WHERE crew_contact_id = ? AND id NOT IN (
			   SELECT id FROM crew_statement_replies WHERE crew_contact_id = ? ORDER BY replied_at DESC, id DESC LIMIT ?)`,
			contactID, contactID, keptCrewStatementReplies); err != nil {
			return fmt.Errorf("prune crew statement replies: %w", err)
		}
		return nil
	})
	if err != nil {
		return CrewStatementReply{}, err
	}
	return reply, nil
}

func (s *Store) CrewContactIDByStatementToken(ctx context.Context, token string) (int64, error) {
	if token == "" {
		return 0, ErrNotFound
	}
	var id int64
	err := s.db.QueryRowContext(ctx, `SELECT id FROM crew_contacts WHERE statement_token = ?`, token).Scan(&id)
	return id, notFoundIfNoRows(err)
}

func (s *Store) LatestCrewStatementReply(ctx context.Context, contactID int64) (*CrewStatementReply, error) {
	var reply CrewStatementReply
	var repliedAt string
	err := s.db.QueryRowContext(ctx,
		`SELECT status, note, replied_by, paid_total, unpaid_total, replied_at FROM crew_statement_replies
		 WHERE crew_contact_id = ? ORDER BY replied_at DESC, id DESC LIMIT 1`, contactID).
		Scan(&reply.Status, &reply.Note, &reply.By, &reply.PaidTotal, &reply.UnpaidTotal, &repliedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("latest crew statement reply: %w", err)
	}
	reply.RepliedAt = mustParseTime(repliedAt)
	return &reply, nil
}

func (s *Store) recordCrewStatementOpen(ctx context.Context, token string) (bool, error) {
	now := s.Now()
	stamp := formatTime(now)
	result, err := s.db.ExecContext(ctx,
		`UPDATE crew_contacts SET statement_open_count = statement_open_count + 1,
		   statement_first_opened_at = COALESCE(statement_first_opened_at, ?), statement_last_opened_at = ?
		 WHERE statement_token = ? AND (statement_last_opened_at IS NULL OR statement_last_opened_at <= ?)`,
		stamp, stamp, token, formatTime(now.Add(-LinkVisitWindow)))
	if err != nil {
		return false, fmt.Errorf("record crew statement open: %w", err)
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return false, fmt.Errorf("record crew statement open: %w", err)
	}
	return affected > 0, nil
}

func (s *Store) crewStatementOpens(ctx context.Context, contactID int64) (CrewStatementOpens, error) {
	var opens CrewStatementOpens
	var first, last sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT statement_first_opened_at, statement_last_opened_at, statement_open_count FROM crew_contacts WHERE id = ?`, contactID).
		Scan(&first, &last, &opens.OpenCount)
	if err != nil {
		return opens, notFoundIfNoRows(err)
	}
	opens.FirstOpenedAt = parseTime(first)
	opens.LastOpenedAt = parseTime(last)
	return opens, nil
}
