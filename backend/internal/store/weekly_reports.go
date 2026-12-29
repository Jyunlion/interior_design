package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	MaxWeeklyReportPhotos  = 6
	maxWeeklyPhotoChoices  = 90
	maxWeeklyWords         = 80
	maxWeeklyProgress      = 120
	maxWeeklyLines         = 600
	maxWeeklyCaption       = 30
	weeklyReportDays       = 7
	weeklyReportQuietAfter = 21
)

type WeeklyReportPhotoInput struct {
	PhotoID       int64  `json:"photoId"`
	BeforePhotoID int64  `json:"beforePhotoId"`
	Caption       string `json:"caption"`
}

type WeeklyReportInput struct {
	Photos   []WeeklyReportPhotoInput `json:"photos"`
	Words    string                   `json:"words"`
	Done     string                   `json:"done"`
	Progress string                   `json:"progress"`
	Coming   string                   `json:"coming"`
	Asks     string                   `json:"asks"`
}

type WeeklyReportReminderInput struct {
	Off bool `json:"off"`
}

type WeeklyReportPhoto struct {
	PhotoID       int64  `json:"photoId"`
	TakenOn       string `json:"takenOn"`
	BeforePhotoID int64  `json:"beforePhotoId,omitempty"`
	BeforeTakenOn string `json:"beforeTakenOn,omitempty"`
	Caption       string `json:"caption,omitempty"`
}

type WeeklyReport struct {
	ID       int64               `json:"id"`
	WeekNo   int                 `json:"weekNo,omitempty"`
	From     string              `json:"from"`
	To       string              `json:"to"`
	Words    string              `json:"words"`
	Done     string              `json:"done"`
	Progress string              `json:"progress"`
	Coming   string              `json:"coming"`
	Asks     string              `json:"asks"`
	Photos   []WeeklyReportPhoto `json:"photos"`
	SentAt   *time.Time          `json:"sentAt,omitempty"`
	OpenedAt *time.Time          `json:"openedAt,omitempty"`
}

type WeeklyPhotoChoice struct {
	PhotoID       int64  `json:"photoId"`
	TakenOn       string `json:"takenOn"`
	Spot          string `json:"spot,omitempty"`
	BeforePhotoID int64  `json:"beforePhotoId,omitempty"`
	BeforeTakenOn string `json:"beforeTakenOn,omitempty"`
	Saved         bool   `json:"saved,omitempty"`
}

type WeeklyReports struct {
	From       string              `json:"from"`
	To         string              `json:"to"`
	WeekNo     int                 `json:"weekNo,omitempty"`
	Off        bool                `json:"off,omitempty"`
	Photos     []WeeklyPhotoChoice `json:"photos"`
	CrewPhotos []WeeklyPhotoChoice `json:"crewPhotos,omitempty"`
	Draft      *WeeklyReport       `json:"draft"`
	Sent       []WeeklyReport      `json:"sent"`
}

type WeeklyReportState struct {
	Due        bool   `json:"due,omitempty"`
	LastSentOn string `json:"lastSentOn,omitempty"`
	Opened     bool   `json:"opened,omitempty"`
}

const showableWeeklyPhoto = viewablePhoto + ` AND ` + scenePhotoFilter + ` AND NOT p.client_upload AND NOT p.link_upload
	AND p.punch_item_id IS NULL AND p.punch_fix_item_id IS NULL AND p.change_order_id IS NULL AND p.crew_photo_item_id IS NULL
	AND p.crew_rework_assignment_id IS NULL AND p.repair_request_id IS NULL
	AND (p.site_log_id IS NOT NULL OR p.photo_spot_id IS NOT NULL)
	AND NOT EXISTS (SELECT 1 FROM site_logs l WHERE l.id = p.site_log_id AND (l.concealed_work = 1 OR l.from_intake OR l.only_me OR l.stop_reason <> ''))`

const finishedCrewPhoto = viewablePhoto + ` AND ` + scenePhotoFilter + ` AND NOT p.client_upload AND p.site_log_id IS NULL AND p.photo_spot_id IS NULL
	AND p.crew_photo_item_id IS NULL AND p.crew_rework_assignment_id IS NULL AND p.crew_handoff_assignment_id IS NULL AND p.punch_fix_item_id IS NULL
	AND EXISTS (SELECT 1 FROM crew_assignments done WHERE done.id = p.crew_assignment_id AND done.done_at IS NOT NULL)`

const weeklyPhotoTakenOn = `COALESCE(p.spot_taken_on, (SELECT l.log_date FROM site_logs l WHERE l.id = p.site_log_id), '')`

const weeklyReportJSON = `json_build_object('id', w.id, 'weekNo', w.week_no, 'from', w.from_on, 'to', w.to_on, 'words', w.words, 'done', w.done,
	'progress', w.progress, 'coming', w.coming, 'asks', w.asks, 'sentAt', w.sent_at, 'openedAt', w.opened_at,
	'photos', COALESCE((SELECT json_agg(json_build_object('photoId', p.id, 'takenOn', rp.taken_on, 'caption', rp.caption, 'beforePhotoId', COALESCE(b.id, 0),
			'beforeTakenOn', CASE WHEN b.id IS NULL THEN '' ELSE rp.before_taken_on END) ORDER BY rp.position)
		FROM weekly_report_photos rp JOIN photos p ON p.id = rp.photo_id
		LEFT JOIN photos b ON b.id = rp.before_photo_id AND (b.site_log_id IS NOT NULL OR b.photo_spot_id IS NOT NULL)
			AND NOT EXISTS (SELECT 1 FROM site_logs own WHERE own.id = b.site_log_id AND own.only_me)
		WHERE rp.report_id = w.id AND ` + outsideOwnLogs + ` AND (rp.uploaded OR p.site_log_id IS NOT NULL OR p.photo_spot_id IS NOT NULL)), '[]'))`

const sentWeeklyReportsJSON = `(SELECT COALESCE(json_agg(` + weeklyReportJSON + ` ORDER BY w.sent_at DESC, w.id DESC), '[]') FROM weekly_reports w WHERE w.sent_at IS NOT NULL AND w.case_id = `

func scanWeeklyReport(row rowScanner) (int64, WeeklyReport, error) {
	var caseID int64
	var encoded string
	var report WeeklyReport
	if err := row.Scan(&caseID, &encoded); err != nil {
		return 0, report, err
	}
	return caseID, report, json.Unmarshal([]byte(encoded), &report)
}

func (s *Store) listWeeklyReports(ctx context.Context, scope caseScope) (byCase[WeeklyReport], error) {
	where, args := scope.filter("w.case_id")
	reports := byCase[WeeklyReport]{}
	err := eachRow(ctx, s.db, "weekly reports", `SELECT w.case_id, `+weeklyReportJSON+` FROM weekly_reports w WHERE `+where+` ORDER BY w.sent_at DESC NULLS FIRST, w.id DESC`, args,
		func(row rowScanner) error {
			caseID, report, err := scanWeeklyReport(row)
			reports.add(caseID, report)
			return err
		})
	return reports, err
}

func weeklyReportsForClient(encoded string) ([]WeeklyReport, error) {
	reports := []WeeklyReport{}
	if err := json.Unmarshal([]byte(encoded), &reports); err != nil {
		return nil, fmt.Errorf("decode the weekly reports for the client: %w", err)
	}
	for i := range reports {
		reports[i].OpenedAt = nil
	}
	return reports, nil
}

func (s *Store) WeeklyReportPhotoVisible(ctx context.Context, caseID, photoID int64) bool {
	reports, err := s.listWeeklyReports(ctx, oneCase(caseID))
	return err == nil && slices.ContainsFunc(reports.of(caseID), func(report WeeklyReport) bool {
		return report.SentAt != nil && slices.ContainsFunc(report.Photos, func(photo WeeklyReportPhoto) bool { return photo.PhotoID == photoID || photo.BeforePhotoID == photoID })
	})
}

type caseReader interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

type weeklyCase struct {
	off        bool
	startedOn  string
	lastSentTo string
}

func readWeeklyCase(ctx context.Context, q caseReader, caseID int64, lock string) (weeklyCase, error) {
	var c weeklyCase
	err := q.QueryRowContext(ctx,
		`SELECT weekly_report_off, COALESCE((SELECT MIN(a.starts_on) FROM `+siteVisits+` a WHERE a.case_id = cases.id), ''),
		        COALESCE((SELECT MAX(w.to_on) FROM weekly_reports w WHERE w.case_id = cases.id AND w.sent_at IS NOT NULL), '')
		 FROM cases WHERE id = ?`+lock, caseID).Scan(&c.off, &c.startedOn, &c.lastSentTo)
	return c, notFoundIfNoRows(err)
}

func (c weeklyCase) week(now time.Time) (from, to string, weekNo int) {
	today := now.In(domain.Taipei)
	to = today.Format(time.DateOnly)
	from = today.AddDate(0, 0, 1-weeklyReportDays).Format(time.DateOnly)
	if c.lastSentTo >= from {
		last, err := time.Parse(time.DateOnly, c.lastSentTo)
		if err == nil {
			from = min(last.AddDate(0, 0, 1).Format(time.DateOnly), to)
		}
	}
	started, err := time.Parse(time.DateOnly, c.startedOn)
	if err != nil || c.startedOn > to {
		return from, to, 0
	}
	end, _ := time.Parse(time.DateOnly, to)
	return from, to, int(end.Sub(started).Hours()/24)/weeklyReportDays + 1
}

func (s *Store) CaseWeeklyReports(ctx context.Context, caseID int64) (WeeklyReports, error) {
	view := WeeklyReports{Photos: []WeeklyPhotoChoice{}, Sent: []WeeklyReport{}}
	var c weeklyCase
	var reports byCase[WeeklyReport]
	err := s.concurrently(ctx,
		func(ctx context.Context) (err error) { c, err = readWeeklyCase(ctx, s.db, caseID, ""); return err },
		func(ctx context.Context) (err error) {
			reports, err = s.listWeeklyReports(ctx, oneCase(caseID))
			return err
		},
		func(ctx context.Context) (err error) {
			view.Photos, err = s.weeklyPhotoChoices(ctx, caseID)
			return err
		},
		func(ctx context.Context) (err error) {
			view.CrewPhotos, err = s.finishedCrewPhotos(ctx, caseID)
			return err
		})
	if err != nil {
		return view, err
	}
	view.Off = c.off
	view.From, view.To, view.WeekNo = c.week(s.Now())
	for _, report := range reports.of(caseID) {
		if report.SentAt != nil {
			view.Sent = append(view.Sent, report)
		} else if view.Draft == nil && report.To >= view.From {
			view.Draft = &report
		}
	}
	return view, nil
}

func (s *Store) weeklyPhotoChoices(ctx context.Context, caseID int64) ([]WeeklyPhotoChoice, error) {
	choices := []WeeklyPhotoChoice{}
	err := eachRow(ctx, s.db, "photos for the weekly report",
		`WITH showable AS (SELECT p.id, p.photo_spot_id, p.inspiration_id, `+weeklyPhotoTakenOn+` AS taken_on FROM photos p WHERE p.case_id = ? AND `+showableWeeklyPhoto+`)
		 SELECT now.id, now.taken_on, COALESCE(spot.name, ''), COALESCE(earlier.id, 0), COALESCE(earlier.taken_on, ''), now.inspiration_id IS NOT NULL
		 FROM showable now LEFT JOIN photo_spots spot ON spot.id = now.photo_spot_id
		 LEFT JOIN LATERAL (SELECT e.id, e.taken_on FROM showable e WHERE e.photo_spot_id = now.photo_spot_id AND e.taken_on < now.taken_on ORDER BY e.taken_on, e.id LIMIT 1) earlier ON TRUE
		 ORDER BY now.taken_on DESC, now.id LIMIT ?`, []any{caseID, maxWeeklyPhotoChoices},
		func(row rowScanner) error {
			var choice WeeklyPhotoChoice
			if err := row.Scan(&choice.PhotoID, &choice.TakenOn, &choice.Spot, &choice.BeforePhotoID, &choice.BeforeTakenOn, &choice.Saved); err != nil {
				return err
			}
			choices = append(choices, choice)
			return nil
		})
	return choices, err
}

func (s *Store) finishedCrewPhotos(ctx context.Context, caseID int64) ([]WeeklyPhotoChoice, error) {
	var choices []WeeklyPhotoChoice
	err := eachRow(ctx, s.db, "crew photos for the weekly report",
		`SELECT p.id, p.created_at, a.trade FROM photos p JOIN crew_assignments a ON a.id = p.crew_assignment_id
		 WHERE p.case_id = ? AND `+finishedCrewPhoto+` ORDER BY p.created_at DESC, p.id LIMIT ?`, []any{caseID, maxWeeklyPhotoChoices},
		func(row rowScanner) error {
			var choice WeeklyPhotoChoice
			var createdAt string
			if err := row.Scan(&choice.PhotoID, &createdAt, &choice.Spot); err != nil {
				return err
			}
			choice.TakenOn = mustParseTime(createdAt).In(domain.Taipei).Format(time.DateOnly)
			choices = append(choices, choice)
			return nil
		})
	return choices, err
}

func trimmedLines(text string) string {
	lines := []string{}
	for line := range strings.Lines(text) {
		if line = strings.TrimSpace(line); line != "" {
			lines = append(lines, line)
		}
	}
	return strings.Join(lines, "\n")
}

func (input WeeklyReportInput) normalized() (WeeklyReportInput, error) {
	input.Words = strings.Join(strings.Fields(input.Words), " ")
	input.Progress = strings.Join(strings.Fields(input.Progress), " ")
	for _, field := range []*string{&input.Done, &input.Coming, &input.Asks} {
		*field = trimmedLines(*field)
	}
	input.Photos = slices.Clone(input.Photos)
	for i := range input.Photos {
		input.Photos[i].Caption = strings.Join(strings.Fields(input.Photos[i].Caption), " ")
		if len([]rune(input.Photos[i].Caption)) > maxWeeklyCaption {
			return input, fmt.Errorf("%w: a caption of the weekly report is too long", ErrInvalid)
		}
	}
	for _, field := range []struct {
		text  string
		limit int
	}{{input.Words, maxWeeklyWords}, {input.Progress, maxWeeklyProgress}, {input.Done, maxWeeklyLines}, {input.Coming, maxWeeklyLines}, {input.Asks, maxWeeklyLines}} {
		if len([]rune(field.text)) > field.limit {
			return input, fmt.Errorf("%w: text of the weekly report is too long", ErrInvalid)
		}
	}
	if len(input.Photos) > MaxWeeklyReportPhotos {
		return input, fmt.Errorf("%w: too many photos in the weekly report", ErrInvalid)
	}
	if len(input.Photos) == 0 && input.Words == "" && input.Done == "" && input.Coming == "" {
		return input, fmt.Errorf("%w: the weekly report is empty", ErrInvalid)
	}
	return input, nil
}

func (input WeeklyReportInput) sameAs(report WeeklyReport) bool {
	return input.Words == report.Words && input.Done == report.Done && input.Progress == report.Progress && input.Coming == report.Coming && input.Asks == report.Asks &&
		slices.EqualFunc(input.Photos, report.Photos, func(a WeeklyReportPhotoInput, b WeeklyReportPhoto) bool {
			return a.PhotoID == b.PhotoID && a.BeforePhotoID == b.BeforePhotoID && a.Caption == b.Caption
		})
}

func (s *Store) SendWeeklyReport(ctx context.Context, caseID int64, input WeeklyReportInput) (WeeklyReports, string, error) {
	input, err := input.normalized()
	if err != nil {
		return WeeklyReports{}, "", err
	}
	var token string
	err = s.inTx(ctx, func(tx *Tx) error {
		c, err := readWeeklyCase(ctx, tx, caseID, ` FOR UPDATE`)
		if err != nil {
			return err
		}
		stamp := s.timestamp()
		if token, err = ensureShareLink(ctx, tx, caseID, ShareProgress, caseID, stamp); err != nil {
			return err
		}
		from, to, weekNo := c.week(s.Now())
		_, last, err := scanWeeklyReport(tx.QueryRowContext(ctx, `SELECT w.case_id, `+weeklyReportJSON+` FROM weekly_reports w WHERE w.case_id = ? AND w.to_on = ? AND w.sent_at IS NOT NULL ORDER BY w.sent_at DESC, w.id DESC LIMIT 1`, caseID, to))
		if err == nil && input.sameAs(last) {
			return nil
		}
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return fmt.Errorf("last weekly report: %w", err)
		}
		tx.later(`DELETE FROM weekly_reports WHERE case_id = ? AND sent_at IS NULL`, caseID)
		var id int64
		err = tx.QueryRowContext(ctx,
			`INSERT INTO weekly_reports (case_id, week_no, from_on, to_on, words, done, progress, coming, asks, created_at, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
			caseID, weekNo, from, to, input.Words, input.Done, input.Progress, input.Coming, input.Asks, stamp, stamp).Scan(&id)
		if err != nil {
			return fmt.Errorf("save the weekly report: %w", err)
		}
		photos := make([]statement, len(input.Photos))
		for position, photo := range input.Photos {
			if photos[position], err = weeklyPhotoRow(ctx, tx, caseID, id, position, photo); err != nil {
				return err
			}
		}
		for _, photo := range photos {
			tx.later(photo.query, photo.args...)
		}
		return nil
	})
	if err != nil {
		return WeeklyReports{}, "", err
	}
	view, err := answer(s, WeeklyReports{}, func() (WeeklyReports, error) { return s.CaseWeeklyReports(ctx, caseID) })
	return view, token, err
}

func weeklyPhotoRow(ctx context.Context, tx *Tx, caseID, reportID int64, position int, photo WeeklyReportPhotoInput) (statement, error) {
	var takenOn, createdAt, beforeTakenOn string
	var uploaded bool
	err := tx.QueryRowContext(ctx,
		`SELECT `+weeklyPhotoTakenOn+`, p.created_at, p.site_log_id IS NULL AND p.photo_spot_id IS NULL FROM photos p
		 WHERE p.id = ? AND p.case_id = ? AND ((`+showableWeeklyPhoto+`) OR (`+finishedCrewPhoto+`) OR (`+notDefectOrChange+` AND `+uploadedByDesignerOnly+` AND NOT `+inProposal+`))`,
		photo.PhotoID, caseID).Scan(&takenOn, &createdAt, &uploaded)
	if errors.Is(err, sql.ErrNoRows) {
		return statement{}, fmt.Errorf("%w: this photo cannot be in the weekly report", ErrInvalid)
	}
	if err != nil {
		return statement{}, fmt.Errorf("check a photo of the weekly report: %w", err)
	}
	if takenOn == "" {
		takenOn = mustParseTime(createdAt).In(domain.Taipei).Format(time.DateOnly)
	}
	if photo.BeforePhotoID != 0 {
		err = tx.QueryRowContext(ctx,
			`SELECT `+weeklyPhotoTakenOn+` FROM photos p WHERE p.id = ? AND p.case_id = ? AND `+showableWeeklyPhoto+`
			 AND p.photo_spot_id = (SELECT a.photo_spot_id FROM photos a WHERE a.id = ?)`, photo.BeforePhotoID, caseID, photo.PhotoID).Scan(&beforeTakenOn)
		if errors.Is(err, sql.ErrNoRows) {
			return statement{}, fmt.Errorf("%w: compare only photos of one angle in the weekly report", ErrInvalid)
		}
		if err != nil {
			return statement{}, fmt.Errorf("check the earlier photo of the weekly report: %w", err)
		}
	}
	return statement{`INSERT INTO weekly_report_photos (report_id, position, photo_id, before_photo_id, taken_on, before_taken_on, caption, uploaded) VALUES (?, ?, ?, NULLIF(CAST(? AS BIGINT), 0), ?, ?, ?, ?)`, []any{
		reportID, position, photo.PhotoID, photo.BeforePhotoID, takenOn, beforeTakenOn, photo.Caption, uploaded}}, nil
}

func (s *Store) WithdrawWeeklyReport(ctx context.Context, id int64) (WeeklyReports, error) {
	var caseID int64
	err := s.db.QueryRowContext(ctx, `UPDATE weekly_reports SET sent_at = NULL, opened_at = NULL WHERE id = ? AND sent_at IS NOT NULL RETURNING case_id`, id).Scan(&caseID)
	if err != nil {
		return WeeklyReports{}, notFoundIfNoRows(err)
	}
	return s.CaseWeeklyReports(ctx, caseID)
}

func (s *Store) SetWeeklyReportReminder(ctx context.Context, caseID int64, input WeeklyReportReminderInput) (WeeklyReports, error) {
	result, err := s.db.ExecContext(ctx, `UPDATE cases SET weekly_report_off = ? WHERE id = ?`, input.Off, caseID)
	if err != nil {
		return WeeklyReports{}, fmt.Errorf("set the weekly report reminder: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return WeeklyReports{}, ErrNotFound
	}
	return s.CaseWeeklyReports(ctx, caseID)
}

const weeklyReportColumn = `(SELECT json_build_object('off', cases.weekly_report_off, 'sentAt', w.sent_at, 'openedAt', w.opened_at, 'firstLogOn', logs.first_on, 'lastLogOn', logs.last_on)
	FROM (SELECT MIN(l.log_date) AS first_on, MAX(l.log_date) AS last_on FROM site_logs l WHERE l.case_id = cases.id AND NOT l.from_intake) logs
	LEFT JOIN LATERAL (SELECT r.sent_at, r.opened_at FROM weekly_reports r WHERE r.case_id = cases.id AND r.sent_at IS NOT NULL ORDER BY r.sent_at DESC LIMIT 1) w ON TRUE)`

func weeklyReportState(raw sql.NullString, c Case, now time.Time) (*WeeklyReportState, error) {
	var scan struct {
		Off        bool       `json:"off"`
		SentAt     *time.Time `json:"sentAt"`
		OpenedAt   *time.Time `json:"openedAt"`
		FirstLogOn string     `json:"firstLogOn"`
		LastLogOn  string     `json:"lastLogOn"`
	}
	if err := json.Unmarshal([]byte(raw.String), &scan); err != nil {
		return nil, fmt.Errorf("decode the weekly report state: %w", err)
	}
	daysAgo := func(days int) string { return now.In(domain.Taipei).AddDate(0, 0, -days).Format(time.DateOnly) }
	state := WeeklyReportState{LastSentOn: taipeiDate(scan.SentAt), Opened: scan.OpenedAt != nil}
	weekAgo := daysAgo(weeklyReportDays)
	workedThisWeek := scan.LastLogOn > weekAgo
	if state.LastSentOn != "" {
		state.Due = state.LastSentOn <= weekAgo && (workedThisWeek || state.LastSentOn >= daysAgo(weeklyReportQuietAfter))
	} else {
		state.Due = workedThisWeek && scan.FirstLogOn <= weekAgo
	}
	state.Due = state.Due && !scan.Off && c.AcceptedAt == nil && c.ArchivedAt == nil
	if state == (WeeklyReportState{}) {
		return nil, nil
	}
	return &state, nil
}
