package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	DefaultStopNoticeTitle = "停工公告"
	maxStopNoticeTitle     = 30
	maxStopNoticeMessage   = 500
	maxStopNoticeDays      = 62
	StopNoticeLeadDays     = 14
)

type StopNoticeInput struct {
	Title    string  `json:"title"`
	StartsOn string  `json:"startsOn"`
	EndsOn   string  `json:"endsOn"`
	Message  string  `json:"message"`
	CaseIDs  []int64 `json:"caseIds"`
}

type StopNoticeCrew struct {
	AssignmentID int64      `json:"assignmentId"`
	Trade        string     `json:"trade"`
	CrewName     string     `json:"crewName"`
	StartsOn     string     `json:"startsOn"`
	EndsOn       string     `json:"endsOn"`
	SentAt       *time.Time `json:"sentAt"`
	ConfirmedAt  *time.Time `json:"confirmedAt"`
	sundayWork   bool
}

type StopNoticeCase struct {
	CaseID       int64            `json:"caseId"`
	Name         string           `json:"name"`
	ClientName   string           `json:"clientName"`
	ClientSentAt *time.Time       `json:"clientSentAt"`
	Crews        []StopNoticeCrew `json:"crews"`
	site         resumeSite
}

type StopNoticeSentInput struct {
	CaseID       int64 `json:"caseId"`
	AssignmentID int64 `json:"assignmentId"`
}

type StopNotice struct {
	ID        int64               `json:"id"`
	Title     string              `json:"title"`
	StartsOn  string              `json:"startsOn"`
	EndsOn    string              `json:"endsOn"`
	Message   string              `json:"message"`
	Cases     []StopNoticeCase    `json:"cases"`
	Billing   []StopNoticeBilling `json:"billing"`
	Resume    *StopNoticeResume   `json:"resume"`
	CreatedAt time.Time           `json:"createdAt"`
	UpdatedAt time.Time           `json:"updatedAt"`
}

type CaseStopNotice struct {
	ID       int64  `json:"id"`
	CaseID   int64  `json:"-"`
	Title    string `json:"title"`
	StartsOn string `json:"startsOn"`
	EndsOn   string `json:"endsOn"`
	Message  string `json:"message"`
}

type ShareStopNotice struct {
	Title     string   `json:"title"`
	StartsOn  string   `json:"startsOn"`
	EndsOn    string   `json:"endsOn"`
	Message   string   `json:"message"`
	CaseNames []string `json:"caseNames,omitempty"`
	ResumesOn string   `json:"resumesOn,omitempty"`
}

const stopNoticeOffColumn = `COALESCE((SELECT string_agg(n.starts_on || ' ' || n.ends_on || ' ' || n.title, chr(10) ORDER BY n.starts_on, n.id)
	FROM stop_notice_cases nc JOIN stop_notices n ON n.id = nc.stop_notice_id WHERE nc.case_id = cases.id), '')`

func stopNoticeOffOf(caseID string) string {
	return `COALESCE((SELECT string_agg(n.starts_on || ' ' || n.ends_on || ' ' || n.title, chr(10) ORDER BY n.starts_on, n.id)
	FROM stop_notice_cases nc JOIN stop_notices n ON n.id = nc.stop_notice_id WHERE nc.case_id = ` + caseID + `), '')`
}

var crewStopNoticeOffColumn = stopNoticeOffOf("c.id")

func decodeStopNoticeOffDays(text string) []domain.OffDay {
	days := []domain.OffDay{}
	for line := range strings.SplitSeq(text, "\n") {
		parts := strings.SplitN(line, " ", 3)
		if len(parts) == 3 {
			days = append(days, domain.OffDaysInRange(parts[0], parts[1], parts[2])...)
		}
	}
	return days
}

func (input StopNoticeInput) normalized() (StopNoticeInput, error) {
	input.Title = strings.Join(strings.Fields(input.Title), " ")
	if input.Title == "" {
		input.Title = DefaultStopNoticeTitle
	}
	if utf8.RuneCountInString(input.Title) > maxStopNoticeTitle {
		return input, fmt.Errorf("%w: title must be at most %d characters", ErrInvalid, maxStopNoticeTitle)
	}
	input.Message = strings.TrimSpace(input.Message)
	if utf8.RuneCountInString(input.Message) > maxStopNoticeMessage {
		return input, fmt.Errorf("%w: message must be at most %d characters", ErrInvalid, maxStopNoticeMessage)
	}
	start, errStart := time.Parse(time.DateOnly, input.StartsOn)
	end, errEnd := time.Parse(time.DateOnly, input.EndsOn)
	if errStart != nil || errEnd != nil {
		return input, fmt.Errorf("%w: start and end must be YYYY-MM-DD", ErrInvalid)
	}
	if end.Before(start) {
		return input, fmt.Errorf("%w: end must not be before start", ErrInvalid)
	}
	if end.Sub(start) >= maxStopNoticeDays*24*time.Hour {
		return input, fmt.Errorf("%w: a notice covers at most %d days", ErrInvalid, maxStopNoticeDays)
	}
	ids := []int64{}
	for _, id := range input.CaseIDs {
		if !slices.Contains(ids, id) {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return input, fmt.Errorf("%w: choose at least one case", ErrInvalid)
	}
	input.CaseIDs = ids
	return input, nil
}

func (s *Store) CreateStopNotice(ctx context.Context, input StopNoticeInput) (StopNotice, error) {
	input, err := input.normalized()
	if err != nil {
		return StopNotice{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		now := s.timestamp()
		if err := tx.QueryRowContext(ctx,
			`INSERT INTO stop_notices (title, starts_on, ends_on, message, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
			input.Title, input.StartsOn, input.EndsOn, input.Message, now, now).Scan(&id); err != nil {
			return fmt.Errorf("insert stop notice: %w", err)
		}
		return linkStopNoticeCases(ctx, tx, id, input.CaseIDs)
	})
	if err != nil {
		return StopNotice{}, err
	}
	return s.GetStopNotice(ctx, id)
}

func (s *Store) UpdateStopNotice(ctx context.Context, id int64, input StopNoticeInput) (StopNotice, error) {
	input, err := input.normalized()
	if err != nil {
		return StopNotice{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx,
			`DELETE FROM stop_notice_sends WHERE stop_notice_id = ?
			   AND EXISTS (SELECT 1 FROM stop_notices WHERE id = ? AND (title <> ? OR starts_on <> ? OR ends_on <> ? OR message <> ?))`,
			id, id, input.Title, input.StartsOn, input.EndsOn, input.Message); err != nil {
			return fmt.Errorf("reset stop notice sends: %w", err)
		}
		result, err := tx.ExecContext(ctx,
			`UPDATE stop_notices SET title = ?, starts_on = ?, ends_on = ?, message = ?, updated_at = ? WHERE id = ?`,
			input.Title, input.StartsOn, input.EndsOn, input.Message, s.timestamp(), id)
		if err != nil {
			return fmt.Errorf("update stop notice: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return ErrNotFound
		}
		return linkStopNoticeCases(ctx, tx, id, input.CaseIDs)
	})
	if err != nil {
		return StopNotice{}, err
	}
	return s.GetStopNotice(ctx, id)
}

func linkStopNoticeCases(ctx context.Context, tx *Tx, noticeID int64, caseIDs []int64) error {
	for _, caseID := range caseIDs {
		var allowed bool
		err := tx.QueryRowContext(ctx,
			`SELECT (NOT is_sample AND archived_at IS NULL AND accepted_at IS NULL)
			        OR EXISTS (SELECT 1 FROM stop_notice_cases WHERE stop_notice_id = ? AND case_id = cases.id)
			 FROM cases WHERE id = ?`, noticeID, caseID).Scan(&allowed)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return fmt.Errorf("%w: case %d does not exist", ErrInvalid, caseID)
			}
			return fmt.Errorf("check stop notice case: %w", err)
		}
		if !allowed {
			return fmt.Errorf("%w: case %d is archived or accepted", ErrInvalid, caseID)
		}
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM stop_notice_cases WHERE stop_notice_id = ?`, noticeID); err != nil {
		return fmt.Errorf("clear stop notice cases: %w", err)
	}
	for _, caseID := range caseIDs {
		if _, err := tx.ExecContext(ctx, `INSERT INTO stop_notice_cases (stop_notice_id, case_id) VALUES (?, ?)`, noticeID, caseID); err != nil {
			return fmt.Errorf("link stop notice case: %w", err)
		}
	}
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM stop_notice_sends WHERE stop_notice_id = ? AND case_id NOT IN (SELECT case_id FROM stop_notice_cases WHERE stop_notice_id = ?)`,
		noticeID, noticeID); err != nil {
		return fmt.Errorf("drop sends of removed cases: %w", err)
	}
	return nil
}

func (s *Store) RecordStopNoticeSent(ctx context.Context, id int64, input StopNoticeSentInput) (StopNotice, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		var linked bool
		if err := tx.QueryRowContext(ctx,
			`SELECT EXISTS (SELECT 1 FROM stop_notice_cases WHERE stop_notice_id = ? AND case_id = ?)`, id, input.CaseID).Scan(&linked); err != nil {
			return fmt.Errorf("check stop notice case: %w", err)
		}
		if !linked {
			return ErrNotFound
		}
		if input.AssignmentID != 0 {
			var belongs bool
			if err := tx.QueryRowContext(ctx,
				`SELECT EXISTS (SELECT 1 FROM crew_assignments WHERE id = ? AND case_id = ?)`, input.AssignmentID, input.CaseID).Scan(&belongs); err != nil {
				return fmt.Errorf("check stop notice crew: %w", err)
			}
			if !belongs {
				return fmt.Errorf("%w: assignment %d is not on case %d", ErrInvalid, input.AssignmentID, input.CaseID)
			}
		}
		_, err := tx.ExecContext(ctx,
			`INSERT INTO stop_notice_sends (stop_notice_id, case_id, assignment_id, sent_at) VALUES (?, ?, ?, ?)
			 ON CONFLICT (stop_notice_id, case_id, assignment_id) DO UPDATE SET sent_at = EXCLUDED.sent_at`,
			id, input.CaseID, input.AssignmentID, s.timestamp())
		if err != nil {
			return fmt.Errorf("record stop notice send: %w", err)
		}
		return nil
	})
	if err != nil {
		return StopNotice{}, err
	}
	return s.GetStopNotice(ctx, id)
}

type stopNoticeSendKey struct{ noticeID, caseID, assignmentID int64 }

func (s *Store) stopNoticeSends(ctx context.Context) (map[stopNoticeSendKey]*time.Time, error) {
	sends := map[stopNoticeSendKey]*time.Time{}
	err := eachRow(ctx, s.db, "stop notice sends", `SELECT stop_notice_id, case_id, assignment_id, sent_at FROM stop_notice_sends`, nil,
		func(row rowScanner) error {
			var key stopNoticeSendKey
			var sentAt string
			if err := row.Scan(&key.noticeID, &key.caseID, &key.assignmentID, &sentAt); err != nil {
				return err
			}
			sends[key] = parseTime(sql.NullString{String: sentAt, Valid: true})
			return nil
		})
	return sends, err
}

func (s *Store) DeleteStopNotice(ctx context.Context, id int64) error {
	result, err := s.db.ExecContext(ctx, `DELETE FROM stop_notices WHERE id = ?`, id)
	if err != nil {
		return fmt.Errorf("delete stop notice: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) GetStopNotice(ctx context.Context, id int64) (StopNotice, error) {
	notices, err := s.queryStopNotices(ctx, `WHERE id = ?`, id)
	if err != nil {
		return StopNotice{}, err
	}
	if len(notices) == 0 {
		return StopNotice{}, ErrNotFound
	}
	return notices[0], nil
}

func (s *Store) ListStopNotices(ctx context.Context) ([]StopNotice, error) {
	return s.queryStopNotices(ctx, `ORDER BY ends_on DESC, id DESC`)
}

func (s *Store) queryStopNotices(ctx context.Context, tail string, args ...any) ([]StopNotice, error) {
	notices := []StopNotice{}
	err := eachRow(ctx, s.db, "stop notices", `SELECT id, title, starts_on, ends_on, message, created_at, updated_at FROM stop_notices `+tail, args,
		func(row rowScanner) error {
			var notice StopNotice
			var createdAt, updatedAt string
			if err := row.Scan(&notice.ID, &notice.Title, &notice.StartsOn, &notice.EndsOn, &notice.Message, &createdAt, &updatedAt); err != nil {
				return err
			}
			notice.CreatedAt, notice.UpdatedAt = mustParseTime(createdAt), mustParseTime(updatedAt)
			notice.Cases = []StopNoticeCase{}
			notices = append(notices, notice)
			return nil
		})
	if err != nil || len(notices) == 0 {
		return notices, err
	}
	cases, err := s.stopNoticeCases(ctx)
	if err != nil {
		return nil, err
	}
	sends, err := s.stopNoticeSends(ctx)
	if err != nil {
		return nil, err
	}
	for i := range notices {
		notice := &notices[i]
		for _, linked := range cases[notice.ID] {
			linked.ClientSentAt = sends[stopNoticeSendKey{notice.ID, linked.CaseID, 0}]
			crews := make([]StopNoticeCrew, len(linked.Crews))
			for j, crew := range linked.Crews {
				crew.SentAt = sends[stopNoticeSendKey{notice.ID, linked.CaseID, crew.AssignmentID}]
				crews[j] = crew
			}
			linked.Crews = crews
			notice.Cases = append(notice.Cases, linked)
		}
	}
	if err := s.withStopNoticeBilling(ctx, notices); err != nil {
		return nil, err
	}
	withStopNoticeResume(notices, s.taipeiToday())
	return notices, nil
}

func (s *Store) stopNoticeCases(ctx context.Context) (map[int64][]StopNoticeCase, error) {
	crews, err := s.stopNoticeCrews(ctx)
	if err != nil {
		return nil, err
	}
	byNotice := map[int64][]StopNoticeCase{}
	err = eachRow(ctx, s.db, "stop notice cases",
		`SELECT nc.stop_notice_id, c.id, c.name, c.client_name, c.address, (c.archived_at IS NULL AND c.accepted_at IS NULL),
		        c.off_weekdays, c.work_on_holidays, c.extra_off_dates, c.work_hours, `+crewStopNoticeOffColumn+`
		 FROM stop_notice_cases nc JOIN cases c ON c.id = nc.case_id ORDER BY nc.stop_notice_id, c.name, c.id`, nil,
		func(row rowScanner) error {
			var noticeID int64
			var linked StopNoticeCase
			var calendar crewCalendarScan
			if err := row.Scan(&noticeID, &linked.CaseID, &linked.Name, &linked.ClientName, &linked.site.address, &linked.site.active,
				&calendar.offWeekdays, &calendar.workOnHolidays, &calendar.extraOff, &linked.site.workHours, &calendar.noticeOff); err != nil {
				return err
			}
			linked.site.calendar = calendar.workCalendar()
			linked.Crews = crews.of(linked.CaseID)
			byNotice[noticeID] = append(byNotice[noticeID], linked)
			return nil
		})
	return byNotice, err
}

func (s *Store) stopNoticeCrews(ctx context.Context) (byCase[StopNoticeCrew], error) {
	crews := byCase[StopNoticeCrew]{}
	err := eachRow(ctx, s.db, "stop notice crews",
		`SELECT a.case_id, a.id, a.trade, a.crew_name, CAST(`+crewEntryDayOf("a")+` AS TEXT), a.ends_on, a.confirmed_at, a.sunday_work FROM `+siteVisits+` a
		 WHERE a.done_at IS NULL AND a.ends_on >= ? AND a.case_id IN (SELECT case_id FROM stop_notice_cases)
		 ORDER BY a.case_id, a.starts_on, a.id`, []any{s.taipeiToday()},
		func(row rowScanner) error {
			var caseID int64
			var crew StopNoticeCrew
			var confirmedAt sql.NullString
			if err := row.Scan(&caseID, &crew.AssignmentID, &crew.Trade, &crew.CrewName, scanEntryDay(&crew.StartsOn), &crew.EndsOn, &confirmedAt, &crew.sundayWork); err != nil {
				return err
			}
			crew.ConfirmedAt = parseTime(confirmedAt)
			crews.add(caseID, crew)
			return nil
		})
	return crews, err
}

func (s *Store) shareStopNoticeWindow() (string, string) {
	today := s.Now().In(domain.Taipei)
	return today.Format(time.DateOnly), today.AddDate(0, 0, StopNoticeLeadDays).Format(time.DateOnly)
}

func (s *Store) ShareStopNotices(ctx context.Context, caseID int64) ([]ShareStopNotice, error) {
	return s.shareStopNotices(ctx, caseID, 0)
}

func (s *Store) CrewShareStopNotices(ctx context.Context, caseID int64, calendar domain.WorkCalendar, sundayWork bool) ([]ShareStopNotice, error) {
	notices, err := s.shareStopNotices(ctx, caseID, StopNoticeResumeBannerDays)
	if err != nil {
		return nil, err
	}
	today, _ := s.shareStopNoticeWindow()
	banners := []ShareStopNotice{}
	for _, notice := range notices {
		if banner, ok := crewResumeBanner(notice, calendar, sundayWork, today); ok {
			banners = append(banners, banner)
		}
	}
	return banners, nil
}

func (s *Store) shareStopNotices(ctx context.Context, caseID int64, lookbackDays int) ([]ShareStopNotice, error) {
	_, horizon := s.shareStopNoticeWindow()
	since := s.Now().In(domain.Taipei).AddDate(0, 0, -lookbackDays).Format(time.DateOnly)
	notices := []ShareStopNotice{}
	err := eachRow(ctx, s.db, "share stop notices",
		`SELECT n.title, n.starts_on, n.ends_on, n.message FROM stop_notices n JOIN stop_notice_cases nc ON nc.stop_notice_id = n.id
		 WHERE nc.case_id = ? AND n.ends_on >= ? AND n.starts_on <= ? ORDER BY n.starts_on, n.id`, []any{caseID, since, horizon},
		func(row rowScanner) error {
			var notice ShareStopNotice
			if err := row.Scan(&notice.Title, &notice.StartsOn, &notice.EndsOn, &notice.Message); err != nil {
				return err
			}
			notices = append(notices, notice)
			return nil
		})
	return notices, err
}

func (s *Store) CrewScheduleStopNotices(ctx context.Context, token string) ([]ShareStopNotice, error) {
	if token == "" {
		return nil, ErrNotFound
	}
	today, horizon := s.shareStopNoticeWindow()
	since := s.Now().In(domain.Taipei).AddDate(0, 0, -StopNoticeResumeBannerDays).Format(time.DateOnly)
	byID := map[int64]*crewScheduleNotice{}
	order := []int64{}
	err := eachRow(ctx, s.db, "crew schedule stop notices",
		`SELECT DISTINCT n.id, n.title, n.starts_on, n.ends_on, n.message, c.name,
		        c.off_weekdays, c.work_on_holidays, c.extra_off_dates, `+crewStopNoticeOffColumn+`, a.sunday_work
		 FROM stop_notices n JOIN stop_notice_cases nc ON nc.stop_notice_id = n.id JOIN cases c ON c.id = nc.case_id
		 JOIN crew_contacts k ON k.schedule_token = ? JOIN `+siteVisits+` a ON `+crewContactMatch+` AND a.case_id = c.id
		 WHERE n.ends_on >= ? AND n.starts_on <= ? AND c.archived_at IS NULL AND a.ends_on >= ? AND a.done_at IS NULL
		 ORDER BY n.starts_on, n.id`, []any{token, since, horizon, today},
		func(row rowScanner) error {
			var id int64
			var notice ShareStopNotice
			var caseName string
			var calendar crewCalendarScan
			var sundayWork bool
			if err := row.Scan(&id, &notice.Title, &notice.StartsOn, &notice.EndsOn, &notice.Message, &caseName,
				&calendar.offWeekdays, &calendar.workOnHolidays, &calendar.extraOff, &calendar.noticeOff, &sundayWork); err != nil {
				return err
			}
			entry, seen := byID[id]
			if !seen {
				entry = &crewScheduleNotice{notice: notice}
				byID[id] = entry
				order = append(order, id)
			}
			if !slices.Contains(entry.notice.CaseNames, caseName) {
				entry.notice.CaseNames = append(entry.notice.CaseNames, caseName)
			}
			if resumesOn, ok := calendar.workCalendar().FirstCrewWorkingDay(nextDay(notice.EndsOn), resumeSearchEnd(notice.EndsOn), sundayWork); ok && (entry.resumesOn == "" || resumesOn < entry.resumesOn) {
				entry.resumesOn = resumesOn
			}
			return nil
		})
	if err != nil {
		return nil, err
	}
	notices := []ShareStopNotice{}
	for _, id := range order {
		entry := byID[id]
		slices.Sort(entry.notice.CaseNames)
		if banner, ok := resumeBannerFor(entry.notice, entry.resumesOn, today); ok {
			notices = append(notices, banner)
		}
	}
	return notices, nil
}

func (s *Store) listCaseStopNotices(ctx context.Context, scope caseScope) (byCase[CaseStopNotice], error) {
	where, args := scope.filter("nc.case_id")
	list := []CaseStopNotice{}
	err := eachRow(ctx, s.db, "case stop notices",
		`SELECT n.id, nc.case_id, n.title, n.starts_on, n.ends_on, n.message FROM stop_notices n JOIN stop_notice_cases nc ON nc.stop_notice_id = n.id
		 WHERE `+where+` ORDER BY nc.case_id, n.starts_on, n.id`, args,
		func(row rowScanner) error {
			var notice CaseStopNotice
			if err := row.Scan(&notice.ID, &notice.CaseID, &notice.Title, &notice.StartsOn, &notice.EndsOn, &notice.Message); err != nil {
				return err
			}
			list = append(list, notice)
			return nil
		})
	return groupByCase(list, func(notice CaseStopNotice) int64 { return notice.CaseID }), err
}
