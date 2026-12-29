package store

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	minQuickKeyRunes = 16
	maxQuickKeyRunes = 64
)

type QuickRecordInput struct {
	Key       string          `json:"key"`
	SiteLog   *SiteLogInput   `json:"siteLog"`
	Expense   *ExpenseInput   `json:"expense"`
	Todo      *TodoInput      `json:"todo"`
	PunchItem *PunchItemInput `json:"punchItem"`
	SpotPhoto *SpotPhotoInput `json:"spotPhoto,omitempty"`

	PunchRoom    *PunchRoomInput    `json:"punchRoom,omitempty"`
	PunchRecheck *PunchRecheckInput `json:"punchRecheck,omitempty"`

	PhotoDimensions *PhotoDimensionsInput `json:"photoDimensions,omitempty"`

	PhotoItem *PhotoItemShotInput `json:"photoItem,omitempty"`

	Candidate *SelectionCandidateInput `json:"candidate,omitempty"`
}

type QuickRecord struct {
	ID         int64 `json:"id"`
	AddedToLog bool  `json:"addedToLog"`
	Changed    bool  `json:"changed"`
}

type quickInsert func(ctx context.Context, tx *Tx, caseID int64) (QuickRecord, error)

func (s *Store) RecordQuick(ctx context.Context, caseID int64, input QuickRecordInput) (QuickRecord, error) {
	if length := utf8.RuneCountInString(input.Key); length < minQuickKeyRunes || length > maxQuickKeyRunes {
		return QuickRecord{}, fmt.Errorf("%w: a quick record needs a key", ErrInvalid)
	}
	insert, err := s.quickInsertFor(input)
	if err != nil {
		return QuickRecord{}, err
	}
	content, err := json.Marshal(input)
	if err != nil {
		return QuickRecord{}, fmt.Errorf("encode quick record: %w", err)
	}
	fingerprint := contentHash(fmt.Sprintf("%d|%s", caseID, content))
	var record QuickRecord
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		claimed, err := tx.ExecContext(ctx,
			`INSERT INTO quick_records (key, case_id, fingerprint, record_id, created_at) VALUES (?, ?, ?, 0, ?) ON CONFLICT (key) DO NOTHING`,
			input.Key, caseID, fingerprint, s.timestamp())
		if err != nil {
			return fmt.Errorf("claim quick record: %w", err)
		}
		if fresh, _ := claimed.RowsAffected(); fresh == 0 {
			record, err = recordedBefore(ctx, tx, input.Key, fingerprint)
			return err
		}
		if record, err = insert(ctx, tx, caseID); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE quick_records SET record_id = ?, added_to_log = ? WHERE key = ?`, record.ID, record.AddedToLog, input.Key); err != nil {
			return fmt.Errorf("remember quick record: %w", err)
		}
		return nil
	})
	if err != nil {
		return QuickRecord{}, err
	}
	return record, nil
}

func recordedBefore(ctx context.Context, tx *Tx, key, fingerprint string) (QuickRecord, error) {
	var record QuickRecord
	if err := tx.QueryRowContext(ctx, `SELECT record_id, added_to_log, fingerprint <> ? FROM quick_records WHERE key = ?`, fingerprint, key).
		Scan(&record.ID, &record.AddedToLog, &record.Changed); err != nil {
		return QuickRecord{}, fmt.Errorf("read quick record: %w", err)
	}
	return record, nil
}

func (s *Store) quickInsertFor(input QuickRecordInput) (quickInsert, error) {
	var inserts []quickInsert
	var failures []error
	add := func(insert quickInsert, err error) {
		inserts = append(inserts, insert)
		failures = append(failures, err)
	}
	if input.SiteLog != nil {
		add(s.quickSiteLog(*input.SiteLog))
	}
	if input.Expense != nil {
		expense, err := s.newExpenseInput(*input.Expense)
		add(recordedAs(func(ctx context.Context, tx *Tx, caseID int64) (int64, error) {
			return s.addExpense(ctx, tx, caseID, expense)
		}), err)
	}
	if input.Todo != nil {
		todo, err := input.Todo.normalized()
		add(recordedAs(func(ctx context.Context, tx *Tx, caseID int64) (int64, error) {
			return s.addTodo(ctx, tx, caseID, todo)
		}), err)
	}
	if input.PunchItem != nil {
		item, err := input.PunchItem.normalized()
		add(recordedAs(func(ctx context.Context, tx *Tx, caseID int64) (int64, error) {
			return s.addPunchItem(ctx, tx, caseID, item)
		}), err)
	}
	if input.SpotPhoto != nil {
		add(s.quickSpotPhoto(*input.SpotPhoto))
	}
	if input.PunchRoom != nil {
		add(s.quickPunchRoom(*input.PunchRoom))
	}
	if input.PunchRecheck != nil {
		add(s.quickPunchRecheck(*input.PunchRecheck))
	}
	if input.PhotoDimensions != nil {
		add(s.quickPhotoDimensions(*input.PhotoDimensions))
	}
	if input.PhotoItem != nil {
		add(s.quickPhotoItemShot(*input.PhotoItem))
	}
	if input.Candidate != nil {
		add(s.quickSelectionCandidate(*input.Candidate))
	}
	if len(inserts) != 1 {
		return nil, fmt.Errorf("%w: a quick record holds exactly one thing", ErrInvalid)
	}
	return inserts[0], failures[0]
}

func recordedAs(insert func(ctx context.Context, tx *Tx, caseID int64) (int64, error)) quickInsert {
	return func(ctx context.Context, tx *Tx, caseID int64) (QuickRecord, error) {
		id, err := insert(ctx, tx, caseID)
		return QuickRecord{ID: id}, err
	}
}

func (s *Store) quickSiteLog(input SiteLogInput) (quickInsert, error) {
	lines := nonBlankLines(input.Summary)
	note, err := input.normalized()
	if err != nil {
		return nil, err
	}
	return func(ctx context.Context, tx *Tx, caseID int64) (QuickRecord, error) {
		if _, err := tx.ExecContext(ctx, `SELECT id FROM cases WHERE id = ? FOR NO KEY UPDATE`, caseID); err != nil {
			return QuickRecord{}, fmt.Errorf("lock case for its log of the day: %w", err)
		}
		existing, err := scanSiteLog(tx.QueryRowContext(ctx,
			`SELECT `+siteLogColumns+` FROM site_logs WHERE case_id = ? AND log_date = ? AND NOT from_intake AND only_me = ? ORDER BY id DESC LIMIT 1`, caseID, note.LogDate, note.hiddenFromClient()))
		if errors.Is(err, sql.ErrNoRows) {
			id, err := s.insertSiteLog(ctx, tx, caseID, note)
			return QuickRecord{ID: id}, err
		}
		if err != nil {
			return QuickRecord{}, fmt.Errorf("find the log of the day: %w", err)
		}
		return QuickRecord{ID: existing.ID, AddedToLog: true}, s.addToSiteLog(ctx, tx, existing, lines, note)
	}, nil
}

func (s *Store) addToSiteLog(ctx context.Context, tx *Tx, log SiteLog, lines []string, note SiteLogInput) error {
	if _, err := tx.ExecContext(ctx, `UPDATE site_logs SET summary = ?, concealed_work = ?, stop_reason = ? WHERE id = ?`,
		withNewLines(log.Summary, lines), boolToInt(log.ConcealedWork || note.ConcealedWork), cmp.Or(note.StopReason, log.StopReason), log.ID); err != nil {
		return fmt.Errorf("add to the log of the day: %w", err)
	}
	if note.Crews != nil {
		if err := setLogCrews(ctx, tx, log.ID, withNewCrews(log.Crews, note.Crews)); err != nil {
			return err
		}
	}
	var last int
	if err := tx.QueryRowContext(ctx, `SELECT COALESCE(MAX(log_position), 0) FROM photos WHERE site_log_id = ?`, log.ID).Scan(&last); err != nil {
		return fmt.Errorf("find the last photo of the log: %w", err)
	}
	if err := attachLogPhotos(ctx, tx, log.CaseID, log.ID, note, last+1); err != nil {
		return err
	}
	return touchCase(ctx, tx, log.CaseID, s.timestamp())
}

func withNewCrews(crews, more []string) []string {
	together := append([]string{}, crews...)
	for _, crew := range more {
		same := slices.IndexFunc(together, func(other string) bool { return withoutHeadcount(other) == withoutHeadcount(crew) })
		if same >= 0 {
			together[same] = crew
		} else if len(together) < maxLogCrews {
			together = append(together, crew)
		}
	}
	return together
}

var headcount = regexp.MustCompile(`[0-9]+ 人$`)

func withoutHeadcount(crew string) string {
	return headcount.ReplaceAllString(crew, "")
}

func withNewLines(summary string, lines []string) string {
	existing := nonBlankLines(summary)
	if len(existing) == 1 && existing[0] == photoOnlySummary && len(lines) > 0 {
		return strings.Join(lines, "\n")
	}
	kept := strings.TrimRight(summary, " \n")
	for _, line := range lines {
		if !slices.Contains(existing, line) {
			kept += "\n" + line
		}
	}
	return kept
}

func nonBlankLines(text string) []string {
	var lines []string
	for _, line := range strings.Split(text, "\n") {
		if strings.TrimSpace(line) != "" {
			lines = append(lines, strings.TrimRight(line, " \r\t"))
		}
	}
	return lines
}
