package store

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/linechat"
)

const (
	DigestDraft = "draft"
	DigestSaved = "saved"

	lineInsertBatch = 400
	lineDaysLimit   = 60
)

type LineImportResult struct {
	ChatName   string   `json:"chatName"`
	Parsed     int      `json:"parsed"`
	Imported   int      `json:"imported"`
	Duplicates int      `json:"duplicates"`
	Dates      []string `json:"dates"`
}

type LineDigest struct {
	ID           int64              `json:"id"`
	CaseID       int64              `json:"caseId"`
	DigestDate   string             `json:"digestDate"`
	Status       string             `json:"status"`
	Source       string             `json:"source"`
	MessageCount int                `json:"messageCount"`
	Content      linechat.DayDigest `json:"content"`
	SiteLogID    *int64             `json:"siteLogId"`
	CreatedAt    time.Time          `json:"createdAt"`
	UpdatedAt    time.Time          `json:"updatedAt"`
}

type LineDay struct {
	Date           string      `json:"date"`
	MessageCount   int         `json:"messageCount"`
	HasNewMessages bool        `json:"hasNewMessages"`
	DigestFailed   bool        `json:"digestFailed,omitempty"`
	Digest         *LineDigest `json:"digest"`
}

type CaseDay struct {
	CaseID int64
	Date   string
}

type lineRow struct {
	chatName    string
	message     linechat.Message
	fingerprint string
}

func validDate(date string) error {
	if _, err := time.Parse(logDateLayout, date); err != nil {
		return fmt.Errorf("%w: date must be YYYY-MM-DD", ErrInvalid)
	}
	return nil
}

func (s *Store) ImportLineMessages(ctx context.Context, caseID int64, chat linechat.Chat) (LineImportResult, error) {
	chatName := strings.TrimSpace(chat.Name)
	result := LineImportResult{ChatName: chatName, Parsed: len(chat.Messages), Dates: []string{}}
	rows := fingerprintRows(chatName, chat.Messages)
	newDates := map[string]bool{}
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		now := s.timestamp()
		for start := 0; start < len(rows); start += lineInsertBatch {
			end := min(start+lineInsertBatch, len(rows))
			dates, err := insertLineBatch(ctx, tx, caseID, rows[start:end], now)
			if err != nil {
				return err
			}
			for _, date := range dates {
				newDates[date] = true
				result.Imported++
			}
		}
		if result.Imported > 0 {
			return touchCase(ctx, tx, caseID, now)
		}
		return nil
	})
	if err != nil {
		return LineImportResult{}, err
	}
	result.Duplicates = result.Parsed - result.Imported
	for _, message := range chat.Messages {
		if newDates[message.Date] {
			result.Dates = append(result.Dates, message.Date)
			delete(newDates, message.Date)
		}
	}
	return result, nil
}

func fingerprintRows(chatName string, messages []linechat.Message) []lineRow {
	seen := map[string]int{}
	rows := make([]lineRow, 0, len(messages))
	for _, message := range messages {
		key := strings.Join([]string{chatName, message.Date, message.Time, message.Sender, message.Body}, "\x1f")
		seen[key]++
		sum := sha256.Sum256([]byte(fmt.Sprintf("%s\x1f%d", key, seen[key])))
		rows = append(rows, lineRow{chatName: chatName, message: message, fingerprint: hex.EncodeToString(sum[:])})
	}
	return rows
}

func insertLineBatch(ctx context.Context, tx *Tx, caseID int64, rows []lineRow, now string) ([]string, error) {
	var builder strings.Builder
	builder.WriteString(`INSERT INTO line_messages (case_id, chat_name, sent_date, sent_time, sender, body, fingerprint, imported_at) VALUES `)
	args := make([]any, 0, len(rows)*8)
	for i, row := range rows {
		if i > 0 {
			builder.WriteString(", ")
		}
		builder.WriteString("(?, ?, ?, ?, ?, ?, ?, ?)")
		args = append(args, caseID, row.chatName, row.message.Date, row.message.Time, row.message.Sender, row.message.Body, row.fingerprint, now)
	}
	builder.WriteString(` ON CONFLICT (case_id, fingerprint) DO NOTHING RETURNING sent_date`)
	result, err := tx.QueryContext(ctx, builder.String(), args...)
	if err != nil {
		return nil, fmt.Errorf("insert line messages: %w", err)
	}
	defer func() { _ = result.Close() }()
	var dates []string
	for result.Next() {
		var date string
		if err := result.Scan(&date); err != nil {
			return nil, fmt.Errorf("scan line message: %w", err)
		}
		dates = append(dates, date)
	}
	return dates, result.Err()
}

func (s *Store) ListLineDays(ctx context.Context, caseID int64) ([]LineDay, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT sent_date, COUNT(*) FROM line_messages WHERE case_id = ? GROUP BY sent_date ORDER BY sent_date DESC LIMIT ?`,
		caseID, lineDaysLimit)
	if err != nil {
		return nil, fmt.Errorf("list line days: %w", err)
	}
	days := []LineDay{}
	for rows.Next() {
		var day LineDay
		if err := rows.Scan(&day.Date, &day.MessageCount); err != nil {
			_ = rows.Close()
			return nil, fmt.Errorf("scan line day: %w", err)
		}
		days = append(days, day)
	}
	_ = rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	digests, err := s.lineDigestsByDate(ctx, caseID)
	if err != nil {
		return nil, err
	}
	failed, err := s.failedDigestDates(ctx, caseID)
	if err != nil {
		return nil, err
	}
	for i := range days {
		days[i].DigestFailed = failed[days[i].Date]
		if digest, ok := digests[days[i].Date]; ok {
			days[i].Digest = &digest
			days[i].HasNewMessages = digest.Status == DigestDraft && days[i].MessageCount > digest.MessageCount
			days[i].DigestFailed = days[i].DigestFailed && digest.Status == DigestDraft
		}
	}
	return days, nil
}

func (s *Store) failedDigestDates(ctx context.Context, caseID int64) (map[string]bool, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT digest_date FROM line_digest_failures WHERE case_id = ?`, caseID)
	if err != nil {
		return nil, fmt.Errorf("list failed digests: %w", err)
	}
	defer func() { _ = rows.Close() }()
	failed := map[string]bool{}
	for rows.Next() {
		var date string
		if err := rows.Scan(&date); err != nil {
			return nil, fmt.Errorf("scan failed digest: %w", err)
		}
		failed[date] = true
	}
	return failed, rows.Err()
}

func (s *Store) RecordLineDigestFailure(ctx context.Context, caseID int64, date string) error {
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO line_digest_failures (case_id, digest_date, failed_at) VALUES (?, ?, ?)
		 ON CONFLICT (case_id, digest_date) DO UPDATE SET failed_at = EXCLUDED.failed_at`,
		caseID, date, s.timestamp())
	if err != nil {
		return fmt.Errorf("record failed digest: %w", err)
	}
	return nil
}

const lineDigestColumns = `id, case_id, digest_date, status, source, message_count, content, site_log_id, created_at, updated_at`

type rowScanner interface {
	Scan(dest ...any) error
}

func scanLineDigest(row rowScanner) (LineDigest, error) {
	var digest LineDigest
	var content, createdAt, updatedAt string
	var siteLogID sql.NullInt64
	err := row.Scan(&digest.ID, &digest.CaseID, &digest.DigestDate, &digest.Status, &digest.Source,
		&digest.MessageCount, &content, &siteLogID, &createdAt, &updatedAt)
	if err != nil {
		return LineDigest{}, err
	}
	if err := json.Unmarshal([]byte(content), &digest.Content); err != nil {
		return LineDigest{}, fmt.Errorf("decode digest content: %w", err)
	}
	if siteLogID.Valid {
		digest.SiteLogID = &siteLogID.Int64
	}
	digest.CreatedAt = mustParseTime(createdAt)
	digest.UpdatedAt = mustParseTime(updatedAt)
	return digest, nil
}

func (s *Store) lineDigestsByDate(ctx context.Context, caseID int64) (map[string]LineDigest, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT `+lineDigestColumns+` FROM line_digests WHERE case_id = ?`, caseID)
	if err != nil {
		return nil, fmt.Errorf("list line digests: %w", err)
	}
	defer func() { _ = rows.Close() }()
	digests := map[string]LineDigest{}
	for rows.Next() {
		digest, err := scanLineDigest(rows)
		if err != nil {
			return nil, err
		}
		digests[digest.DigestDate] = digest
	}
	return digests, rows.Err()
}

func (s *Store) GetLineDigest(ctx context.Context, id int64) (LineDigest, error) {
	digest, err := scanLineDigest(s.db.QueryRowContext(ctx, `SELECT `+lineDigestColumns+` FROM line_digests WHERE id = ?`, id))
	if err != nil {
		return LineDigest{}, notFoundIfNoRows(err)
	}
	return digest, nil
}

func (s *Store) LineMessagesOn(ctx context.Context, caseID int64, date string) ([]linechat.DayMessage, error) {
	if err := validDate(date); err != nil {
		return nil, err
	}
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT chat_name, sent_time, sender, body FROM line_messages WHERE case_id = ? AND sent_date = ? ORDER BY chat_name, sent_time, id`,
		caseID, date)
	if err != nil {
		return nil, fmt.Errorf("list line messages: %w", err)
	}
	defer func() { _ = rows.Close() }()
	messages := []linechat.DayMessage{}
	for rows.Next() {
		var message linechat.DayMessage
		if err := rows.Scan(&message.ChatName, &message.Time, &message.Sender, &message.Body); err != nil {
			return nil, fmt.Errorf("scan line message: %w", err)
		}
		messages = append(messages, message)
	}
	return messages, rows.Err()
}

func (s *Store) LineDayRequest(ctx context.Context, caseID int64, date string) (linechat.DayRequest, error) {
	messages, err := s.LineMessagesOn(ctx, caseID, date)
	if err != nil {
		return linechat.DayRequest{}, err
	}
	if len(messages) == 0 {
		return linechat.DayRequest{}, fmt.Errorf("%w: no LINE messages on this date", ErrInvalid)
	}
	c, err := s.GetCase(ctx, caseID)
	if err != nil {
		return linechat.DayRequest{}, err
	}
	return linechat.DayRequest{CaseName: c.Name, Address: c.Address, Date: date, Messages: messages}, nil
}

func (s *Store) SaveLineDigest(ctx context.Context, caseID int64, date, source string, messageCount int, content linechat.DayDigest) (LineDigest, error) {
	if err := validDate(date); err != nil {
		return LineDigest{}, err
	}
	encoded, err := json.Marshal(content)
	if err != nil {
		return LineDigest{}, fmt.Errorf("encode digest: %w", err)
	}
	now := s.timestamp()
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		err := tx.QueryRowContext(ctx,
			`INSERT INTO line_digests (case_id, digest_date, status, source, message_count, content, created_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT (case_id, digest_date) DO UPDATE
			 SET source = EXCLUDED.source, message_count = EXCLUDED.message_count, content = EXCLUDED.content, updated_at = EXCLUDED.updated_at
			 WHERE line_digests.status = ?
			 RETURNING id`,
			caseID, date, DigestDraft, source, messageCount, string(encoded), now, now, DigestDraft).Scan(&id)
		if errors.Is(err, sql.ErrNoRows) {
			return fmt.Errorf("%w: digest is already saved as a site log", ErrWrongState)
		}
		if err != nil {
			return fmt.Errorf("save line digest: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM line_digest_failures WHERE case_id = ? AND digest_date = ?`, caseID, date); err != nil {
			return fmt.Errorf("clear failed digest: %w", err)
		}
		return nil
	})
	if err != nil {
		return LineDigest{}, err
	}
	return s.GetLineDigest(ctx, id)
}

func (s *Store) SaveDigestAsSiteLog(ctx context.Context, digestID int64, input SiteLogInput) (SiteLog, error) {
	input, err := input.normalized()
	if err != nil {
		return SiteLog{}, err
	}
	var siteLogID int64
	err = s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		var status string
		err := tx.QueryRowContext(ctx, `SELECT case_id, status FROM line_digests WHERE id = ? FOR UPDATE`, digestID).Scan(&caseID, &status)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if status != DigestDraft {
			return fmt.Errorf("%w: digest is already saved as a site log", ErrWrongState)
		}
		siteLogID, err = s.insertSiteLog(ctx, tx, caseID, input)
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `UPDATE line_digests SET status = ?, site_log_id = ?, updated_at = ? WHERE id = ?`,
			DigestSaved, siteLogID, s.timestamp(), digestID)
		if err != nil {
			return fmt.Errorf("mark digest saved: %w", err)
		}
		return nil
	})
	if err != nil {
		return SiteLog{}, err
	}
	return s.loadSiteLog(ctx, siteLogID)
}

func (s *Store) PendingDigestDays(ctx context.Context, from, to string) ([]CaseDay, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT m.case_id, m.sent_date
		 FROM line_messages m
		 JOIN `+realCases+` c ON c.id = m.case_id AND c.archived_at IS NULL
		 LEFT JOIN line_digests d ON d.case_id = m.case_id AND d.digest_date = m.sent_date
		 WHERE m.sent_date BETWEEN ? AND ?
		 GROUP BY m.case_id, m.sent_date, d.status, d.message_count
		 HAVING d.status IS NULL OR (d.status = ? AND COUNT(*) > d.message_count)
		 ORDER BY m.sent_date, m.case_id`,
		from, to, DigestDraft)
	if err != nil {
		return nil, fmt.Errorf("list pending digest days: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var days []CaseDay
	for rows.Next() {
		var day CaseDay
		if err := rows.Scan(&day.CaseID, &day.Date); err != nil {
			return nil, fmt.Errorf("scan pending day: %w", err)
		}
		days = append(days, day)
	}
	return days, rows.Err()
}
