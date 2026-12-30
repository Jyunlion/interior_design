package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
)

const ShareClientIntake ShareKind = "client_intake"

type IntakeHouseType string

const (
	IntakeHouseNew    IntakeHouseType = "new"
	IntakeHouseResale IntakeHouseType = "resale"
	IntakeHouseOld    IntakeHouseType = "old"
)

type ClientIntakeStatus string

const (
	IntakeWaiting   ClientIntakeStatus = "waiting"
	IntakeSubmitted ClientIntakeStatus = "submitted"
	IntakeConverted ClientIntakeStatus = "converted"
	IntakeDisabled  ClientIntakeStatus = "disabled"
)

const (
	MaxIntakePhotos         = 10
	maxIntakeUploads        = 30
	maxClientIntakes        = 500
	maxIntakeLabelRunes     = 40
	maxIntakeNoteRunes      = 500
	maxIntakeNameRunes      = 40
	maxIntakePhoneRunes     = 30
	maxIntakeAddressRunes   = 200
	maxIntakeSpacesRunes    = 1000
	maxIntakeBudgetRunes    = 40
	maxIntakeAreaRunes      = 40
	maxIntakeAreaPing       = 10000
	maxIntakeBudget         = 1_000_000_000
	clientIntakeListLimit   = 200
	clientIntakeColumns     = `id, token, label, note, contact_name, phone, address, area_ping, budget, house_type, spaces, finish_by, created_at, submitted_at, updated_at, disabled_at, case_id, converted_at, last_opened_at, open_count, last_reminded_at, remind_count, lifestyle, budget_text, paused_at, pause_reason, meeting_on, meeting_at, meeting_move_told_at IS NOT NULL, area_text`
	clientIntakeFormColumns = `id, label, contact_name, phone, address, area_ping, budget, house_type, spaces, finish_by, submitted_at, converted_at, lifestyle, budget_text, area_text`
)

var intakeMonth = regexp.MustCompile(`^\d{4}-(0[1-9]|1[0-2])$`)

type ClientIntakeCreateInput struct {
	Label string `json:"label"`
	Note  string `json:"note"`
}

type ClientIntakeAnswers struct {
	ContactName string          `json:"contactName"`
	Phone       string          `json:"phone"`
	Address     string          `json:"address"`
	AreaPing    float64         `json:"areaPing"`
	AreaText    string          `json:"areaText"`
	Budget      int64           `json:"budget"`
	BudgetText  string          `json:"budgetText"`
	HouseType   IntakeHouseType `json:"houseType"`
	Spaces      string          `json:"spaces"`
	FinishBy    string          `json:"finishBy"`
	Lifestyle   IntakeLifestyle `json:"lifestyle"`
}

type ClientIntakeInput struct {
	ClientIntakeAnswers
	IntakePhotoGroups
}

type IntakePhotoGroups struct {
	PhotoIDs          []int64 `json:"photoIds"`
	ReferencePhotoIDs []int64 `json:"referencePhotoIds"`
}

type ClientIntake struct {
	ID     int64              `json:"id"`
	Token  string             `json:"token"`
	Label  string             `json:"label"`
	Note   string             `json:"note"`
	Status ClientIntakeStatus `json:"status"`
	ClientIntakeAnswers
	IntakePhotoGroups
	CreatedAt    time.Time  `json:"createdAt"`
	SubmittedAt  *time.Time `json:"submittedAt"`
	UpdatedAt    *time.Time `json:"updatedAt"`
	DisabledAt   *time.Time `json:"disabledAt"`
	CaseID       *int64     `json:"caseId"`
	ConvertedAt  *time.Time `json:"convertedAt"`
	LastOpenedAt *time.Time `json:"lastOpenedAt"`
	OpenCount    int        `json:"openCount"`

	LastRemindedAt *time.Time `json:"lastRemindedAt"`
	RemindCount    int        `json:"remindCount"`

	PausedAt    *time.Time `json:"pausedAt"`
	PauseReason string     `json:"pauseReason,omitempty"`

	MeetingOn string `json:"meetingOn,omitempty"`
	MeetingAt string `json:"meetingAt,omitempty"`

	MeetingMoving bool `json:"meetingMoving,omitempty"`

	Portfolio *PortfolioLink `json:"portfolio,omitempty"`
}

type ClientIntakeForm struct {
	Label string `json:"label"`
	ClientIntakeAnswers
	IntakePhotoGroups
	SubmittedAt *time.Time `json:"submittedAt"`
	Locked      bool       `json:"locked"`
}

type IntakePhoto struct {
	ContentType string
	fileName    string
}

func (input ClientIntakeCreateInput) normalized() (ClientIntakeCreateInput, error) {
	input.Label = strings.TrimSpace(input.Label)
	input.Note = strings.TrimSpace(input.Note)
	if utf8.RuneCountInString(input.Label) > maxIntakeLabelRunes || utf8.RuneCountInString(input.Note) > maxIntakeNoteRunes {
		return input, fmt.Errorf("%w: intake label or note is too long", ErrInvalid)
	}
	return input, nil
}

func (input ClientIntakeInput) normalized() (ClientIntakeInput, error) {
	input.ContactName = strings.TrimSpace(input.ContactName)
	input.Phone = strings.TrimSpace(input.Phone)
	input.Address = strings.TrimSpace(input.Address)
	input.Spaces = strings.TrimSpace(input.Spaces)
	input.FinishBy = strings.TrimSpace(input.FinishBy)
	input.BudgetText = strings.TrimSpace(input.BudgetText)
	input.AreaText = strings.TrimSpace(input.AreaText)
	switch {
	case input.ContactName == "":
		return input, fmt.Errorf("%w: intake contact name is required", ErrInvalid)
	case utf8.RuneCountInString(input.ContactName) > maxIntakeNameRunes || utf8.RuneCountInString(input.Phone) > maxIntakePhoneRunes ||
		utf8.RuneCountInString(input.Address) > maxIntakeAddressRunes || utf8.RuneCountInString(input.Spaces) > maxIntakeSpacesRunes ||
		utf8.RuneCountInString(input.BudgetText) > maxIntakeBudgetRunes || utf8.RuneCountInString(input.AreaText) > maxIntakeAreaRunes:
		return input, fmt.Errorf("%w: intake answer is too long", ErrInvalid)
	case input.AreaPing < 0 || input.AreaPing > maxIntakeAreaPing:
		return input, fmt.Errorf("%w: intake area is out of range", ErrInvalid)
	case input.Budget < 0 || input.Budget > maxIntakeBudget:
		return input, fmt.Errorf("%w: intake budget is out of range", ErrInvalid)
	case input.HouseType != "" && !slices.Contains([]IntakeHouseType{IntakeHouseNew, IntakeHouseResale, IntakeHouseOld}, input.HouseType):
		return input, fmt.Errorf("%w: intake house type is unknown", ErrInvalid)
	case input.FinishBy != "" && !intakeMonth.MatchString(input.FinishBy):
		return input, fmt.Errorf("%w: intake finish month must be YYYY-MM", ErrInvalid)
	case len(input.PhotoIDs) > MaxIntakePhotos:
		return input, fmt.Errorf("%w: too many intake photos", ErrInvalid)
	case len(input.ReferencePhotoIDs) > MaxIntakeReferencePhotos:
		return input, fmt.Errorf("%w: too many intake reference photos", ErrInvalid)
	case slices.ContainsFunc(input.ReferencePhotoIDs, func(id int64) bool { return slices.Contains(input.PhotoIDs, id) }):
		return input, fmt.Errorf("%w: intake photo is in both groups", ErrInvalid)
	}
	var err error
	input.Lifestyle, err = input.Lifestyle.normalized()
	return input, err
}

func (intake *ClientIntake) refreshStatus() {
	switch {
	case intake.ConvertedAt != nil:
		intake.Status = IntakeConverted
	case intake.DisabledAt != nil:
		intake.Status = IntakeDisabled
	case intake.SubmittedAt != nil:
		intake.Status = IntakeSubmitted
	default:
		intake.Status = IntakeWaiting
	}
}

func scanClientIntake(row interface{ Scan(...any) error }) (ClientIntake, error) {
	var intake ClientIntake
	var createdAt string
	var submittedAt, updatedAt, disabledAt, convertedAt, lastOpenedAt, remindedAt, pausedAt sql.NullString
	var caseID sql.NullInt64
	var lifestyle []byte
	err := row.Scan(&intake.ID, &intake.Token, &intake.Label, &intake.Note, &intake.ContactName, &intake.Phone, &intake.Address,
		&intake.AreaPing, &intake.Budget, &intake.HouseType, &intake.Spaces, &intake.FinishBy,
		&createdAt, &submittedAt, &updatedAt, &disabledAt, &caseID, &convertedAt, &lastOpenedAt, &intake.OpenCount, &remindedAt, &intake.RemindCount, &lifestyle, &intake.BudgetText, &pausedAt, &intake.PauseReason, &intake.MeetingOn, &intake.MeetingAt, &intake.MeetingMoving, &intake.AreaText)
	if err != nil {
		return ClientIntake{}, err
	}
	if intake.Lifestyle, err = decodeIntakeLifestyle(lifestyle); err != nil {
		return ClientIntake{}, err
	}
	intake.CreatedAt = mustParseTime(createdAt)
	intake.SubmittedAt = parseTime(submittedAt)
	intake.UpdatedAt = parseTime(updatedAt)
	intake.DisabledAt = parseTime(disabledAt)
	intake.ConvertedAt = parseTime(convertedAt)
	intake.LastOpenedAt = parseTime(lastOpenedAt)
	intake.LastRemindedAt = parseTime(remindedAt)
	intake.PausedAt = parseTime(pausedAt)
	if caseID.Valid {
		intake.CaseID = &caseID.Int64
	}
	intake.IntakePhotoGroups = emptyIntakePhotoGroups()
	intake.refreshStatus()
	return intake, nil
}

func (s *Store) CreateClientIntake(ctx context.Context, input ClientIntakeCreateInput) (ClientIntake, error) {
	input, err := input.normalized()
	if err != nil {
		return ClientIntake{}, err
	}
	var count int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM client_intakes`).Scan(&count); err != nil {
		return ClientIntake{}, fmt.Errorf("count client intakes: %w", err)
	}
	if count >= maxClientIntakes {
		return ClientIntake{}, fmt.Errorf("%w: too many client intakes", ErrWrongState)
	}
	token, err := randomToken()
	if err != nil {
		return ClientIntake{}, err
	}
	var id int64
	err = s.db.QueryRowContext(ctx,
		`INSERT INTO client_intakes (token, label, note, created_at) VALUES (?, ?, ?, ?) RETURNING id`,
		token, input.Label, input.Note, s.timestamp()).Scan(&id)
	if err != nil {
		return ClientIntake{}, fmt.Errorf("insert client intake: %w", err)
	}
	return s.GetClientIntake(ctx, id)
}

func (s *Store) UpdateClientIntake(ctx context.Context, id int64, input ClientIntakeCreateInput) (ClientIntake, error) {
	input, err := input.normalized()
	if err != nil {
		return ClientIntake{}, err
	}
	result, err := s.db.ExecContext(ctx, `UPDATE client_intakes SET label = ?, note = ? WHERE id = ?`, input.Label, input.Note, id)
	if err != nil {
		return ClientIntake{}, fmt.Errorf("update client intake: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ClientIntake{}, ErrNotFound
	}
	return s.GetClientIntake(ctx, id)
}

func (s *Store) GetClientIntake(ctx context.Context, id int64) (ClientIntake, error) {
	intake, err := scanClientIntake(s.db.QueryRowContext(ctx, `SELECT `+clientIntakeColumns+` FROM client_intakes WHERE id = ?`, id))
	if err != nil {
		return ClientIntake{}, notFoundIfNoRows(err)
	}
	photos, err := s.keptIntakePhotos(ctx, []int64{id})
	if err != nil {
		return ClientIntake{}, err
	}
	intake.IntakePhotoGroups = photos.of(id)
	return intake, nil
}

func (s *Store) ListClientIntakes(ctx context.Context) ([]ClientIntake, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+clientIntakeColumns+` FROM client_intakes ORDER BY COALESCE(updated_at, created_at) DESC, id DESC LIMIT ?`, clientIntakeListLimit)
	if err != nil {
		return nil, fmt.Errorf("list client intakes: %w", err)
	}
	defer func() { _ = rows.Close() }()
	intakes := []ClientIntake{}
	ids := []int64{}
	for rows.Next() {
		intake, err := scanClientIntake(rows)
		if err != nil {
			return nil, fmt.Errorf("scan client intake: %w", err)
		}
		intakes = append(intakes, intake)
		ids = append(ids, intake.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate client intakes: %w", err)
	}
	photos, err := s.keptIntakePhotos(ctx, ids)
	if err != nil {
		return nil, err
	}
	sends, err := s.ListPortfolioSends(ctx)
	if err != nil {
		return nil, err
	}
	sentTo := map[int64]*PortfolioLink{}
	for index := range sends {
		sentTo[sends[index].IntakeID] = &sends[index]
	}
	for index := range intakes {
		intakes[index].IntakePhotoGroups = photos.of(intakes[index].ID)
		intakes[index].Portfolio = sentTo[intakes[index].ID]
	}
	return intakes, nil
}

type intakePhotosByID map[int64]IntakePhotoGroups

func emptyIntakePhotoGroups() IntakePhotoGroups {
	return IntakePhotoGroups{PhotoIDs: []int64{}, ReferencePhotoIDs: []int64{}}
}

func (photos intakePhotosByID) of(intakeID int64) IntakePhotoGroups {
	if groups, ok := photos[intakeID]; ok {
		return groups
	}
	return emptyIntakePhotoGroups()
}

func (s *Store) keptIntakePhotos(ctx context.Context, intakeIDs []int64) (intakePhotosByID, error) {
	photos := intakePhotosByID{}
	if len(intakeIDs) == 0 {
		return photos, nil
	}
	rows, err := s.db.QueryContext(ctx,
		`SELECT intake_id, id, is_reference FROM client_intake_photos WHERE intake_id = ANY(?) AND kept ORDER BY id`, intakeIDs)
	if err != nil {
		return nil, fmt.Errorf("list intake photos: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var intakeID, photoID int64
		var reference bool
		if err := rows.Scan(&intakeID, &photoID, &reference); err != nil {
			return nil, fmt.Errorf("scan intake photo: %w", err)
		}
		groups := photos.of(intakeID)
		if reference {
			groups.ReferencePhotoIDs = append(groups.ReferencePhotoIDs, photoID)
		} else {
			groups.PhotoIDs = append(groups.PhotoIDs, photoID)
		}
		photos[intakeID] = groups
	}
	return photos, rows.Err()
}

func (s *Store) SetClientIntakeDisabled(ctx context.Context, id int64, disabled bool) (ClientIntake, error) {
	query := `UPDATE client_intakes SET disabled_at = NULL WHERE id = ?`
	args := []any{id}
	if disabled {
		query = `UPDATE client_intakes SET disabled_at = COALESCE(disabled_at, ?) WHERE id = ?`
		args = []any{s.timestamp(), id}
	}
	result, err := s.db.ExecContext(ctx, query, args...)
	if err != nil {
		return ClientIntake{}, fmt.Errorf("set client intake disabled: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ClientIntake{}, ErrNotFound
	}
	return s.GetClientIntake(ctx, id)
}

func (s *Store) activeIntakeID(ctx context.Context, q scopeQueryer, token string, forUpdate bool) (int64, bool, error) {
	if token == "" {
		return 0, false, ErrNotFound
	}
	query := `SELECT id, converted_at IS NOT NULL FROM client_intakes WHERE token = ? AND disabled_at IS NULL`
	if forUpdate {
		query += ` FOR UPDATE`
	}
	var id int64
	var locked bool
	if err := q.QueryRowContext(ctx, query, token).Scan(&id, &locked); err != nil {
		return 0, false, notFoundIfNoRows(err)
	}
	return id, locked, nil
}

func (s *Store) ClientIntakeFormByToken(ctx context.Context, token string) (ClientIntakeForm, error) {
	if token == "" {
		return ClientIntakeForm{}, ErrNotFound
	}
	var form ClientIntakeForm
	var id int64
	var submittedAt, convertedAt sql.NullString
	var lifestyle []byte
	err := s.db.QueryRowContext(ctx, `SELECT `+clientIntakeFormColumns+` FROM client_intakes WHERE token = ? AND disabled_at IS NULL`, token).
		Scan(&id, &form.Label, &form.ContactName, &form.Phone, &form.Address, &form.AreaPing, &form.Budget, &form.HouseType, &form.Spaces, &form.FinishBy,
			&submittedAt, &convertedAt, &lifestyle, &form.BudgetText, &form.AreaText)
	if err != nil {
		return ClientIntakeForm{}, notFoundIfNoRows(err)
	}
	if form.Lifestyle, err = decodeIntakeLifestyle(lifestyle); err != nil {
		return ClientIntakeForm{}, err
	}
	form.SubmittedAt = parseTime(submittedAt)
	form.Locked = convertedAt.Valid
	photos, err := s.keptIntakePhotos(ctx, []int64{id})
	if err != nil {
		return ClientIntakeForm{}, err
	}
	form.IntakePhotoGroups = photos.of(id)
	return form, nil
}

func (s *Store) SubmitClientIntake(ctx context.Context, token string, input ClientIntakeInput) error {
	input, err := input.normalized()
	if err != nil {
		return err
	}
	lifestyle, err := json.Marshal(input.Lifestyle)
	if err != nil {
		return fmt.Errorf("encode intake lifestyle: %w", err)
	}
	var dropped []string
	err = s.inTx(ctx, func(tx *Tx) error {
		id, locked, err := s.activeIntakeID(ctx, tx, token, true)
		if err != nil {
			return err
		}
		if locked {
			return fmt.Errorf("%w: intake is already a case", ErrWrongState)
		}
		if err := keepIntakePhotos(ctx, tx, id, input.IntakePhotoGroups); err != nil {
			return err
		}
		dropped, err = dropUnkeptIntakePhotos(ctx, tx, id)
		if err != nil {
			return err
		}
		now := s.timestamp()
		_, err = tx.ExecContext(ctx,
			`UPDATE client_intakes SET contact_name = ?, phone = ?, address = ?, area_ping = ?, budget = ?, house_type = ?, spaces = ?, finish_by = ?, lifestyle = ?, budget_text = ?, area_text = ?,
			        submitted_at = COALESCE(submitted_at, ?), updated_at = ?, paused_at = NULL, pause_reason = '' WHERE id = ?`,
			input.ContactName, input.Phone, input.Address, input.AreaPing, input.Budget, input.HouseType, input.Spaces, input.FinishBy, string(lifestyle), input.BudgetText, input.AreaText, now, now, id)
		if err != nil {
			return fmt.Errorf("update client intake: %w", err)
		}
		return nil
	})
	if err != nil {
		return err
	}
	s.deleteBlobs(ctx, withThumbs(dropped))
	return nil
}

func keepIntakePhotos(ctx context.Context, tx *Tx, intakeID int64, photos IntakePhotoGroups) error {
	if _, err := tx.ExecContext(ctx, `UPDATE client_intake_photos SET kept = false WHERE intake_id = ?`, intakeID); err != nil {
		return fmt.Errorf("reset intake photos: %w", err)
	}
	if err := keepIntakePhotoGroup(ctx, tx, intakeID, photos.PhotoIDs, false); err != nil {
		return err
	}
	return keepIntakePhotoGroup(ctx, tx, intakeID, photos.ReferencePhotoIDs, true)
}

func keepIntakePhotoGroup(ctx context.Context, tx *Tx, intakeID int64, photoIDs []int64, reference bool) error {
	for _, photoID := range photoIDs {
		result, err := tx.ExecContext(ctx, `UPDATE client_intake_photos SET kept = true, is_reference = ? WHERE id = ? AND intake_id = ?`, reference, photoID, intakeID)
		if err != nil {
			return fmt.Errorf("keep intake photo: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return fmt.Errorf("%w: photo %d does not belong to this intake", ErrInvalid, photoID)
		}
	}
	return nil
}

func dropUnkeptIntakePhotos(ctx context.Context, tx *Tx, intakeID int64) ([]string, error) {
	rows, err := tx.QueryContext(ctx, `DELETE FROM client_intake_photos WHERE intake_id = ? AND NOT kept RETURNING file_name`, intakeID)
	if err != nil {
		return nil, fmt.Errorf("drop intake photos: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var names []string
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, fmt.Errorf("scan dropped intake photo: %w", err)
		}
		names = append(names, name)
	}
	return names, rows.Err()
}

func (s *Store) deleteBlobs(ctx context.Context, names []string) {
	for _, name := range names {
		if err := s.photos.Delete(ctx, name); err != nil {
			slog.Warn("delete photo file", "file", name, "error", err)
		}
	}
}

func (s *Store) CheckIntakeUpload(ctx context.Context, token string) error {
	_, err := s.intakeTakingPhotos(ctx, token)
	return err
}

func (s *Store) intakeTakingPhotos(ctx context.Context, token string) (int64, error) {
	id, locked, err := s.activeIntakeID(ctx, s.db, token, false)
	if err != nil {
		return 0, err
	}
	if locked {
		return 0, fmt.Errorf("%w: intake is already a case", ErrWrongState)
	}
	var uploads int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM client_intake_photos WHERE intake_id = ?`, id).Scan(&uploads); err != nil {
		return 0, fmt.Errorf("count intake photos: %w", err)
	}
	if uploads >= maxIntakeUploads {
		return 0, fmt.Errorf("%w: too many intake uploads", ErrWrongState)
	}
	return id, nil
}

func (s *Store) SaveClientIntakePhoto(ctx context.Context, token, contentType string, data io.Reader) (int64, error) {
	extension, ok := allowedPhotoTypes[contentType]
	if !ok {
		return 0, fmt.Errorf("%w: unsupported photo type", ErrInvalid)
	}
	id, err := s.intakeTakingPhotos(ctx, token)
	if err != nil {
		return 0, err
	}
	content, err := readPhoto(data)
	if err != nil {
		return 0, err
	}
	if err := checkPhotoContent(contentType, content); err != nil {
		return 0, err
	}
	name, err := randomToken()
	if err != nil {
		return 0, err
	}
	fileName := name + extension
	if err := s.photos.Put(ctx, fileName, contentType, content); err != nil {
		return 0, fmt.Errorf("store intake photo: %w", err)
	}
	var photoID int64
	err = s.db.QueryRowContext(ctx,
		`INSERT INTO client_intake_photos (intake_id, file_name, content_type, created_at) VALUES (?, ?, ?, ?) RETURNING id`,
		id, fileName, contentType, s.timestamp()).Scan(&photoID)
	if err != nil {
		_ = s.photos.Delete(ctx, fileName)
		return 0, fmt.Errorf("insert intake photo: %w", err)
	}
	return photoID, nil
}

func (s *Store) ClientIntakePhotoByToken(ctx context.Context, token string, photoID int64) (IntakePhoto, error) {
	id, _, err := s.activeIntakeID(ctx, s.db, token, false)
	if err != nil {
		return IntakePhoto{}, err
	}
	return s.intakePhoto(ctx, `SELECT file_name, content_type FROM client_intake_photos WHERE id = ? AND intake_id = ?`, photoID, id)
}

func (s *Store) ClientIntakePhoto(ctx context.Context, photoID int64) (IntakePhoto, error) {
	return s.intakePhoto(ctx, `SELECT file_name, content_type FROM client_intake_photos WHERE id = ?`, photoID)
}

func (s *Store) intakePhoto(ctx context.Context, query string, args ...any) (IntakePhoto, error) {
	var photo IntakePhoto
	if err := s.db.QueryRowContext(ctx, query, args...).Scan(&photo.fileName, &photo.ContentType); err != nil {
		return IntakePhoto{}, notFoundIfNoRows(err)
	}
	return photo, nil
}

func (s *Store) OpenIntakePhoto(ctx context.Context, photo IntakePhoto) (io.ReadCloser, int64, error) {
	reader, size, err := s.openServableBlob(ctx, photo.fileName)
	if errors.Is(err, blob.ErrNotFound) {
		return nil, 0, ErrNotFound
	}
	if err != nil {
		return nil, 0, fmt.Errorf("open intake photo: %w", err)
	}
	return reader, size, nil
}

func (s *Store) OpenIntakePhotoSized(ctx context.Context, photo IntakePhoto, size PhotoSize) (io.ReadCloser, int64, error) {
	return s.openSized(ctx, photo.fileName, size, func() (io.ReadCloser, int64, error) { return s.OpenIntakePhoto(ctx, photo) })
}

func (s *Store) CreateCaseFromIntake(ctx context.Context, intakeID int64, input CaseInput) (Case, error) {
	input, err := input.normalized()
	if err != nil {
		return Case{}, err
	}
	copies, err := s.copyIntakePhotos(ctx, intakeID)
	if err != nil {
		return Case{}, err
	}
	var caseID int64
	var unused []string
	err = s.inTx(ctx, func(tx *Tx) error {
		var submitted, converted bool
		err := tx.QueryRowContext(ctx,
			`SELECT submitted_at IS NOT NULL, converted_at IS NOT NULL FROM client_intakes WHERE id = ? FOR UPDATE`, intakeID).Scan(&submitted, &converted)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if converted {
			return fmt.Errorf("%w: intake is already a case", ErrWrongState)
		}
		if !submitted {
			return fmt.Errorf("%w: intake is not submitted yet", ErrWrongState)
		}
		now := s.timestamp()
		caseID, err = insertCase(ctx, tx, input, now)
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `UPDATE client_intakes SET case_id = ?, converted_at = ?, paused_at = NULL, pause_reason = '' WHERE id = ?`, caseID, now, intakeID)
		if err != nil {
			return fmt.Errorf("link intake case: %w", err)
		}
		if err := carryIntakeMeeting(ctx, tx, intakeID, caseID, now); err != nil {
			return err
		}
		unused, err = s.attachIntakePhotoCopies(ctx, tx, intakeID, caseID, copies, now)
		return err
	})
	if err != nil {
		s.deleteBlobs(ctx, copiedFileNames(copies))
		return Case{}, err
	}
	s.deleteBlobs(ctx, unused)
	return s.GetCase(ctx, caseID)
}
