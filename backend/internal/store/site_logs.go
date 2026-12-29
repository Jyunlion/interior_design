package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	logDateLayout       = "2006-01-02"
	maxLogCrews         = 20
	maxLogCrewRunes     = 60
	maxLogCaptionRunes  = 100
	photoOnlySummary    = "現場照片"
	logPhotosInOrder    = "log_position, id"
	logCaptionsByPhoto  = `COALESCE((SELECT CAST(json_object_agg(p.id, p.log_caption) AS TEXT) FROM photos p WHERE p.site_log_id = site_logs.id AND p.log_caption <> ''), '')`
	reorderedLogPhotos  = `UPDATE photos SET log_position = ? WHERE id = ?`
	recaptionedLogPhoto = `UPDATE photos SET log_caption = ? WHERE id = ?`
)

type SiteLogInput struct {
	LogDate       string  `json:"logDate"`
	Summary       string  `json:"summary"`
	ConcealedWork bool    `json:"concealedWork"`
	PhotoIDs      []int64 `json:"photoIds"`
	StopReason    string  `json:"stopReason"`
	OnlyMe        *bool   `json:"onlyMe,omitempty"`

	Crews    []string         `json:"crews,omitempty"`
	Captions map[int64]string `json:"captions,omitempty"`

	fromIntake bool
}

type SiteLog struct {
	ID            int64     `json:"id"`
	CaseID        int64     `json:"caseId"`
	LogDate       string    `json:"logDate"`
	Summary       string    `json:"summary"`
	ConcealedWork bool      `json:"concealedWork"`
	PhotoIDs      []int64   `json:"photoIds"`
	StopReason    string    `json:"stopReason"`
	FromIntake    bool      `json:"fromIntake,omitempty"`
	OnlyMe        bool      `json:"onlyMe,omitempty"`
	CreatedAt     time.Time `json:"createdAt"`

	Crews    []string         `json:"crews,omitzero"`
	Captions map[int64]string `json:"captions,omitempty"`
}

func (input SiteLogInput) hiddenFromClient() bool {
	return input.OnlyMe != nil && *input.OnlyMe
}

func (input SiteLogInput) normalized() (SiteLogInput, error) {
	input.Summary = strings.TrimSpace(input.Summary)
	if _, err := time.Parse(logDateLayout, input.LogDate); err != nil {
		return input, fmt.Errorf("%w: log date must be YYYY-MM-DD", ErrInvalid)
	}
	label, ok := stopReasonLabels[input.StopReason]
	if !ok {
		return input, fmt.Errorf("%w: unknown stop reason", ErrInvalid)
	}
	if input.Summary == "" && input.StopReason != "" {
		input.Summary = "停工（" + label + "）"
	}
	if input.Summary == "" && len(input.PhotoIDs) > 0 {
		input.Summary = photoOnlySummary
	}
	if input.Summary == "" {
		return input, fmt.Errorf("%w: summary is required", ErrInvalid)
	}
	if input.ConcealedWork && len(input.PhotoIDs) == 0 {
		return input, fmt.Errorf("%w: concealed work needs at least one photo", ErrInvalid)
	}
	var err error
	if input.Crews, err = tidyCrews(input.Crews); err != nil {
		return input, err
	}
	input.Captions, err = captionsOf(input.PhotoIDs, input.Captions)
	return input, err
}

func tidyCrews(crews []string) ([]string, error) {
	if crews == nil {
		return nil, nil
	}
	tidy := []string{}
	for _, crew := range crews {
		crew = strings.Join(strings.Fields(crew), " ")
		if utf8.RuneCountInString(crew) > maxLogCrewRunes {
			return nil, fmt.Errorf("%w: crew name is too long", ErrInvalid)
		}
		if crew != "" && !slices.Contains(tidy, crew) {
			tidy = append(tidy, crew)
		}
	}
	if len(tidy) > maxLogCrews {
		return nil, fmt.Errorf("%w: too many crews in one log", ErrInvalid)
	}
	return tidy, nil
}

func captionsOf(photoIDs []int64, captions map[int64]string) (map[int64]string, error) {
	if captions == nil {
		return nil, nil
	}
	kept := map[int64]string{}
	for _, id := range photoIDs {
		caption := strings.Join(strings.Fields(captions[id]), " ")
		if utf8.RuneCountInString(caption) > maxLogCaptionRunes {
			return nil, fmt.Errorf("%w: photo caption is too long", ErrInvalid)
		}
		kept[id] = caption
	}
	return kept, nil
}

func crewsText(crews []string) (string, error) {
	if crews == nil {
		return "", nil
	}
	text, err := json.Marshal(crews)
	if err != nil {
		return "", fmt.Errorf("encode log crews: %w", err)
	}
	return string(text), nil
}

func (s *Store) CreateSiteLog(ctx context.Context, caseID int64, input SiteLogInput) (SiteLog, error) {
	input, err := input.normalized()
	if err != nil {
		return SiteLog{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		var err error
		id, err = s.insertSiteLog(ctx, tx, caseID, input)
		return err
	})
	if err != nil {
		return SiteLog{}, err
	}
	return answer(s, SiteLog{ID: id}, func() (SiteLog, error) { return s.loadSiteLog(ctx, id) })
}

func (s *Store) insertSiteLog(ctx context.Context, tx *Tx, caseID int64, input SiteLogInput) (int64, error) {
	if err := ensureCaseExists(ctx, tx, caseID); err != nil {
		return 0, err
	}
	crews, err := crewsText(input.Crews)
	if err != nil {
		return 0, err
	}
	now := s.timestamp()
	var id int64
	attached := []int64{}
	err = eachRow(ctx, tx, "new site log",
		`WITH log AS (INSERT INTO site_logs (case_id, log_date, summary, concealed_work, stop_reason, from_intake, only_me, crews, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id),
		 attached AS (UPDATE photos SET site_log_id = log.id, log_position = given.position FROM log, `+givenLogPhotos+` RETURNING photos.id)
		 SELECT id, TRUE FROM log UNION ALL SELECT id, FALSE FROM attached`,
		[]any{caseID, input.LogDate, input.Summary, boolToInt(input.ConcealedWork), input.StopReason, input.fromIntake, input.hiddenFromClient(), crews, now, 1, input.PhotoIDs, caseID},
		func(row rowScanner) error {
			var rowID int64
			var isLog bool
			if err := row.Scan(&rowID, &isLog); err != nil {
				return err
			}
			if isLog {
				id = rowID
			} else {
				attached = append(attached, rowID)
			}
			return nil
		})
	if err != nil {
		return 0, err
	}
	if err := ensureAttached(input.PhotoIDs, attached); err != nil {
		return 0, err
	}
	captionLogPhotos(tx, input)
	return id, touchCase(ctx, tx, caseID, now)
}

const givenLogPhotos = `(SELECT id, MAX(place) + CAST(? AS BIGINT) - 1 AS position FROM unnest(CAST(? AS BIGINT[])) WITH ORDINALITY listed(id, place) GROUP BY id) given
		 WHERE photos.id = given.id AND photos.case_id = ? AND photos.transfer_milestone_id IS NULL`

func attachLogPhotos(ctx context.Context, tx *Tx, caseID, logID int64, input SiteLogInput, from int) error {
	if err := attachEach(ctx, tx, input.PhotoIDs, `UPDATE photos SET site_log_id = ?, log_position = given.position FROM `+givenLogPhotos+` RETURNING photos.id`,
		logID, from, input.PhotoIDs, caseID); err != nil {
		return err
	}
	captionLogPhotos(tx, input)
	return nil
}

func captionLogPhotos(tx *Tx, input SiteLogInput) {
	for _, photoID := range input.PhotoIDs {
		if caption, given := input.Captions[photoID]; given {
			tx.later(recaptionedLogPhoto, caption, photoID)
		}
	}
}

const siteLogColumns = `id, case_id, log_date, summary, concealed_work, stop_reason, from_intake, only_me, created_at, crews, ` + logCaptionsByPhoto

func scanSiteLog(row interface{ Scan(...any) error }, extra ...any) (SiteLog, error) {
	var log SiteLog
	var concealed int
	var createdAt, crews, captions string
	if err := row.Scan(append([]any{&log.ID, &log.CaseID, &log.LogDate, &log.Summary, &concealed, &log.StopReason, &log.FromIntake, &log.OnlyMe, &createdAt, &crews, &captions}, extra...)...); err != nil {
		return SiteLog{}, err
	}
	if crews != "" {
		if err := json.Unmarshal([]byte(crews), &log.Crews); err != nil {
			return SiteLog{}, fmt.Errorf("decode log crews: %w", err)
		}
	}
	if captions != "" {
		if err := json.Unmarshal([]byte(captions), &log.Captions); err != nil {
			return SiteLog{}, fmt.Errorf("decode log captions: %w", err)
		}
	}
	log.ConcealedWork = concealed == 1
	log.CreatedAt = mustParseTime(createdAt)
	return log, nil
}

func (s *Store) loadSiteLog(ctx context.Context, id int64) (SiteLog, error) {
	log, err := scanSiteLog(s.db.QueryRowContext(ctx, `SELECT `+siteLogColumns+` FROM site_logs WHERE id = ?`, id))
	if err != nil {
		return SiteLog{}, notFoundIfNoRows(err)
	}
	log.PhotoIDs, err = photoIDsFor(ctx, s.db, photoOwnerSiteLog, id)
	if err != nil {
		return SiteLog{}, err
	}
	return log, nil
}

func (s *Store) ListSiteLogs(ctx context.Context, caseID int64) ([]SiteLog, error) {
	return listOfCase(ctx, s, caseID, s.listSiteLogs)
}

func (s *Store) ListProgressSiteLogs(ctx context.Context, caseID int64) ([]SiteLog, error) {
	logs, err := s.ListSiteLogs(ctx, caseID)
	shown := slices.DeleteFunc(logs, func(log SiteLog) bool { return log.FromIntake || log.OnlyMe })
	for i := range shown {
		shown[i].Crews = nil
	}
	return shown, err
}

func (s *Store) listSiteLogs(ctx context.Context, scope caseScope) (byCase[SiteLog], error) {
	where, args := scope.filter("case_id")
	photos, err := photoIDsByOwner(ctx, s.db, photoOwnerSiteLog, scope)
	if err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+siteLogColumns+` FROM site_logs WHERE `+where+` ORDER BY log_date DESC, id DESC`, args...)
	if err != nil {
		return nil, fmt.Errorf("list site logs: %w", err)
	}
	defer func() { _ = rows.Close() }()
	logs := byCase[SiteLog]{}
	for rows.Next() {
		log, err := scanSiteLog(rows)
		if err != nil {
			return nil, fmt.Errorf("scan site log: %w", err)
		}
		log.PhotoIDs = nonNilIDs(photos[log.ID])
		logs.add(log.CaseID, log)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate site logs: %w", err)
	}
	return logs, nil
}

func (s *Store) UpdateSiteLog(ctx context.Context, id int64, input SiteLogInput) (SiteLog, error) {
	input, err := input.normalized()
	if err != nil {
		return SiteLog{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		caseID, err := siteLogCase(ctx, tx, id)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE site_logs SET log_date = ?, summary = ?, concealed_work = ?, stop_reason = ?, only_me = COALESCE(CAST(? AS BOOLEAN), only_me) WHERE id = ?`,
			input.LogDate, input.Summary, boolToInt(input.ConcealedWork), input.StopReason, input.OnlyMe, id); err != nil {
			return fmt.Errorf("update site log: %w", err)
		}
		if input.Crews != nil {
			if err := setLogCrews(ctx, tx, id, input.Crews); err != nil {
				return err
			}
		}
		if err := detachSiteLogPhotos(ctx, tx, id); err != nil {
			return err
		}
		if err := attachLogPhotos(ctx, tx, caseID, id, input, 1); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return SiteLog{}, err
	}
	return s.loadSiteLog(ctx, id)
}

func setLogCrews(ctx context.Context, tx *Tx, id int64, crews []string) error {
	text, err := crewsText(crews)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE site_logs SET crews = ? WHERE id = ?`, text, id); err != nil {
		return fmt.Errorf("set log crews: %w", err)
	}
	return nil
}

func (s *Store) DeleteSiteLog(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		caseID, err := siteLogCase(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := detachSiteLogPhotos(ctx, tx, id); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE line_digests SET status = ?, site_log_id = NULL, updated_at = ? WHERE site_log_id = ?`,
			DigestDraft, s.timestamp(), id); err != nil {
			return fmt.Errorf("reopen line digest: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM site_logs WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete site log: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func siteLogCase(ctx context.Context, tx *Tx, id int64) (int64, error) {
	var caseID int64
	if err := tx.QueryRowContext(ctx, `SELECT case_id FROM site_logs WHERE id = ? FOR UPDATE`, id).Scan(&caseID); err != nil {
		return 0, notFoundIfNoRows(err)
	}
	return caseID, nil
}

func detachSiteLogPhotos(ctx context.Context, tx *Tx, id int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE photos SET site_log_id = NULL WHERE site_log_id = ?`, id); err != nil {
		return fmt.Errorf("detach site log photos: %w", err)
	}
	return nil
}
