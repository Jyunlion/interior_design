package store

import (
	"context"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	maxAwayNote   = 200
	maxAwayDays   = 62
	maxAwayPerson = 120
)

var awayPerson = regexp.MustCompile(`^(?:(?:case|intake|visit):\d+|(?:crew|vendor):.*\S.*)$`)

type AwayPeriodInput struct {
	StartsOn string `json:"startsOn"`
	EndsOn   string `json:"endsOn"`
	Note     string `json:"note"`
}

type AwayPeriod struct {
	ID       int64  `json:"id"`
	StartsOn string `json:"startsOn"`
	EndsOn   string `json:"endsOn"`
	Note     string `json:"note"`
}

type ShareAwayDays struct {
	StartsOn string `json:"startsOn"`
	EndsOn   string `json:"endsOn"`
}

type AwaySentInput struct {
	Person string `json:"person"`
}

type AwaySent struct {
	Person string    `json:"person"`
	SentAt time.Time `json:"sentAt"`
}

func (p AwayPeriod) covers(day string) bool {
	return p.StartsOn <= day && day <= p.EndsOn
}

func (input AwayPeriodInput) normalized() (AwayPeriodInput, error) {
	input.Note = strings.TrimSpace(input.Note)
	if utf8.RuneCountInString(input.Note) > maxAwayNote {
		return input, fmt.Errorf("%w: the note about days away is too long", ErrInvalid)
	}
	days, err := daysInRange(input.StartsOn, input.EndsOn)
	if err == nil && days > maxAwayDays {
		return input, fmt.Errorf("%w: a period away is too long", ErrInvalid)
	}
	return input, err
}

func daysInRange(startsOn, endsOn string) (int, error) {
	start, errStart := time.Parse(time.DateOnly, startsOn)
	end, errEnd := time.Parse(time.DateOnly, endsOn)
	if errStart != nil || errEnd != nil {
		return 0, fmt.Errorf("%w: start and end must be YYYY-MM-DD", ErrInvalid)
	}
	if end.Before(start) {
		return 0, fmt.Errorf("%w: end must not be before start", ErrInvalid)
	}
	return int(end.Sub(start)/(24*time.Hour)) + 1, nil
}

func (s *Store) ListAwayPeriods(ctx context.Context) ([]AwayPeriod, error) {
	return s.queryAwayPeriods(ctx, `ORDER BY starts_on DESC, id DESC`)
}

func (s *Store) queryAwayPeriods(ctx context.Context, tail string, args ...any) ([]AwayPeriod, error) {
	periods := []AwayPeriod{}
	err := eachRow(ctx, s.db, "away periods", `SELECT id, starts_on, ends_on, note FROM away_periods `+tail, args, func(row rowScanner) error {
		var period AwayPeriod
		err := row.Scan(&period.ID, &period.StartsOn, &period.EndsOn, &period.Note)
		periods = append(periods, period)
		return err
	})
	return periods, err
}

func (s *Store) getAwayPeriod(ctx context.Context, id int64) (AwayPeriod, error) {
	periods, err := s.queryAwayPeriods(ctx, `WHERE id = ?`, id)
	if err != nil {
		return AwayPeriod{}, err
	}
	if len(periods) == 0 {
		return AwayPeriod{}, ErrNotFound
	}
	return periods[0], nil
}

func (s *Store) CreateAwayPeriod(ctx context.Context, input AwayPeriodInput) (AwayPeriod, error) {
	return s.saveAwayPeriod(ctx, 0, input)
}

func (s *Store) UpdateAwayPeriod(ctx context.Context, id int64, input AwayPeriodInput) (AwayPeriod, error) {
	return s.saveAwayPeriod(ctx, id, input)
}

func (s *Store) saveAwayPeriod(ctx context.Context, id int64, input AwayPeriodInput) (AwayPeriod, error) {
	input, err := input.normalized()
	if err != nil {
		return AwayPeriod{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		var overlaps bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM away_periods WHERE id <> ? AND starts_on <= ? AND ends_on >= ?)`,
			id, input.EndsOn, input.StartsOn).Scan(&overlaps); err != nil {
			return fmt.Errorf("check overlapping away periods: %w", err)
		}
		if overlaps {
			return fmt.Errorf("%w: these days overlap another period away", ErrInvalid)
		}
		if id == 0 {
			if err := tx.QueryRowContext(ctx, `INSERT INTO away_periods (starts_on, ends_on, note, created_at) VALUES (?, ?, ?, ?) RETURNING id`,
				input.StartsOn, input.EndsOn, input.Note, s.timestamp()).Scan(&id); err != nil {
				return fmt.Errorf("insert away period: %w", err)
			}
			return nil
		}
		if _, err := tx.ExecContext(ctx,
			`DELETE FROM away_period_sends WHERE away_period_id = ? AND EXISTS (SELECT 1 FROM away_periods WHERE id = ? AND (starts_on <> ? OR ends_on <> ?))`,
			id, id, input.StartsOn, input.EndsOn); err != nil {
			return fmt.Errorf("reset away period sends: %w", err)
		}
		result, err := tx.ExecContext(ctx, `UPDATE away_periods SET starts_on = ?, ends_on = ?, note = ? WHERE id = ?`, input.StartsOn, input.EndsOn, input.Note, id)
		if err != nil {
			return fmt.Errorf("update away period: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return ErrNotFound
		}
		return nil
	})
	return AwayPeriod{ID: id, StartsOn: input.StartsOn, EndsOn: input.EndsOn, Note: input.Note}, err
}

func (s *Store) DeleteAwayPeriod(ctx context.Context, id int64) error {
	result, err := s.db.ExecContext(ctx, `DELETE FROM away_periods WHERE id = ?`, id)
	if err != nil {
		return fmt.Errorf("delete away period: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) RecordAwaySent(ctx context.Context, id int64, input AwaySentInput) (AwaySent, error) {
	person := strings.TrimSpace(input.Person)
	if utf8.RuneCountInString(person) > maxAwayPerson || !awayPerson.MatchString(person) {
		return AwaySent{}, fmt.Errorf("%w: unknown person to tell about days away", ErrInvalid)
	}
	period, err := s.getAwayPeriod(ctx, id)
	if err != nil {
		return AwaySent{}, err
	}
	sentAt := s.timestamp()
	err = s.inTx(ctx, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO away_period_sends (away_period_id, person, sent_at) VALUES (?, ?, ?) ON CONFLICT (away_period_id, person) DO UPDATE SET sent_at = EXCLUDED.sent_at`,
			id, person, sentAt); err != nil {
			return fmt.Errorf("record away period send: %w", err)
		}
		return tx.markVisitsMoving(ctx, person, period, s.today(), sentAt)
	})
	return AwaySent{Person: person, SentAt: mustParseTime(sentAt)}, err
}

func (s *Store) awaySends(ctx context.Context, id int64) ([]AwaySent, error) {
	sends := []AwaySent{}
	err := eachRow(ctx, s.db, "away period sends", `SELECT person, sent_at FROM away_period_sends WHERE away_period_id = ? ORDER BY person`, []any{id}, func(row rowScanner) error {
		var sent AwaySent
		var sentAt string
		err := row.Scan(&sent.Person, &sentAt)
		sent.SentAt = mustParseTime(sentAt)
		sends = append(sends, sent)
		return err
	})
	return sends, err
}

const shareAwayDaysJSON = `(SELECT COALESCE(jsonb_agg(jsonb_build_object('startsOn', starts_on, 'endsOn', ends_on) ORDER BY starts_on, id), '[]') FROM away_periods WHERE ends_on >= ?)`
