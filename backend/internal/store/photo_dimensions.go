package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	maxDimensionLines      = 30
	maxDimensionLabelRunes = 20
	maxDimensionIDRunes    = 40
	maxMeasurePhotos       = 300
)

type DimensionLine struct {
	ID       string  `json:"id"`
	FromX    float64 `json:"fromX"`
	FromY    float64 `json:"fromY"`
	ToX      float64 `json:"toX"`
	ToY      float64 `json:"toY"`
	LengthCm int     `json:"lengthCm"`
	Label    string  `json:"label"`
}

type PhotoDimensionsInput struct {
	PhotoID      int64           `json:"photoId"`
	Space        string          `json:"space"`
	Lines        []DimensionLine `json:"lines"`
	Removed      []string        `json:"removed"`
	MeasurePhoto bool            `json:"measurePhoto"`
}

type PhotoDimensions struct {
	PhotoID      int64           `json:"photoId"`
	Space        string          `json:"space"`
	Lines        []DimensionLine `json:"lines"`
	MeasurePhoto bool            `json:"measurePhoto"`
}

type CasePhotoDimensions struct {
	Photos       []PhotoDimensions `json:"photos"`
	SentByOthers []int64           `json:"sentByOthers"`
}

type PhotoDimensionsCopyInput struct {
	FromPhotoID int64 `json:"fromPhotoId"`
}

type SharedPhotoDimensions struct {
	PhotoID int64           `json:"photoId"`
	Lines   []DimensionLine `json:"lines"`
}

const photoInUse = `COALESCE(p.site_log_id, p.change_order_id, p.punch_item_id, p.selection_id, p.crew_rework_assignment_id, p.crew_photo_item_id, p.photo_spot_id) IS NOT NULL`

const photoForCrews = `COALESCE(p.punch_item_id, p.selection_id, p.crew_rework_assignment_id, p.crew_photo_item_id) IS NOT NULL`

const notByDesigner = `(p.link_upload OR p.client_upload OR EXISTS (SELECT 1 FROM site_logs l WHERE l.id = p.site_log_id AND l.from_intake))`

func (line DimensionLine) normalized() (DimensionLine, error) {
	line.Label = strings.TrimSpace(line.Label)
	if line.ID == "" || utf8.RuneCountInString(line.ID) > maxDimensionIDRunes {
		return line, fmt.Errorf("%w: a dimension line needs an id", ErrInvalid)
	}
	for _, share := range []float64{line.FromX, line.FromY, line.ToX, line.ToY} {
		if share < 0 || share > 1 {
			return line, fmt.Errorf("%w: a dimension line must stay on the photo", ErrInvalid)
		}
	}
	if line.LengthCm < 0 || line.LengthCm > maxMeasurementSideCm {
		return line, fmt.Errorf("%w: a dimension must be between 1 and 10000 cm", ErrInvalid)
	}
	if utf8.RuneCountInString(line.Label) > maxDimensionLabelRunes {
		return line, fmt.Errorf("%w: a dimension label is too long", ErrInvalid)
	}
	return line, nil
}

func (input PhotoDimensionsInput) normalized() (PhotoDimensionsInput, error) {
	input.Space = strings.TrimSpace(input.Space)
	if utf8.RuneCountInString(input.Space) > maxMeasurementNameRunes {
		return input, fmt.Errorf("%w: measurement name must be at most 20 characters", ErrInvalid)
	}
	lines := make([]DimensionLine, 0, len(input.Lines))
	for _, line := range input.Lines {
		line, err := line.normalized()
		if err != nil {
			return input, err
		}
		if slices.ContainsFunc(lines, func(other DimensionLine) bool { return other.ID == line.ID }) {
			return input, fmt.Errorf("%w: a dimension line needs an id", ErrInvalid)
		}
		lines = append(lines, line)
	}
	input.Lines = lines
	return input, nil
}

func (input PhotoDimensionsInput) on(stored []DimensionLine) ([]DimensionLine, error) {
	lines := []DimensionLine{}
	changed := map[string]DimensionLine{}
	for _, line := range input.Lines {
		changed[line.ID] = line
	}
	for _, line := range stored {
		if slices.Contains(input.Removed, line.ID) {
			continue
		}
		if edited, ok := changed[line.ID]; ok {
			line = edited
			delete(changed, line.ID)
		}
		lines = append(lines, line)
	}
	for _, line := range input.Lines {
		if _, isNew := changed[line.ID]; isNew {
			lines = append(lines, line)
		}
	}
	if len(lines) > maxDimensionLines {
		return nil, fmt.Errorf("%w: at most %d dimension lines per photo", ErrInvalid, maxDimensionLines)
	}
	return lines, nil
}

func scanPhotoDimensions(row rowScanner, before ...any) (PhotoDimensions, error) {
	var item PhotoDimensions
	var lines []byte
	if err := row.Scan(append(before, &item.PhotoID, &item.Space, &lines, &item.MeasurePhoto)...); err != nil {
		return item, err
	}
	if err := json.Unmarshal(lines, &item.Lines); err != nil {
		return item, fmt.Errorf("decode dimension lines: %w", err)
	}
	return item, nil
}

const photoDimensionColumns = `d.photo_id, d.space, d.lines, d.measure_photo`

func (s *Store) listPhotoDimensions(ctx context.Context, scope caseScope) (byCase[PhotoDimensions], error) {
	return s.photoDimensionsWhere(ctx, scope, `(d.measure_photo OR `+photoInUse+`)`)
}

func (s *Store) photoDimensionsWhere(ctx context.Context, scope caseScope, condition string) (byCase[PhotoDimensions], error) {
	where, args := scope.filter("d.case_id")
	items := byCase[PhotoDimensions]{}
	err := eachRow(ctx, s.db, "photo dimensions",
		`SELECT d.case_id, `+photoDimensionColumns+` FROM photo_dimensions d JOIN photos p ON p.id = d.photo_id WHERE `+where+` AND `+condition+` ORDER BY d.created_at, d.photo_id`, args,
		func(row rowScanner) error {
			var caseID int64
			item, err := scanPhotoDimensions(row, &caseID)
			items.add(caseID, item)
			return err
		})
	return items, err
}

func (s *Store) CasePhotoDimensions(ctx context.Context, caseID int64) (CasePhotoDimensions, error) {
	photos, err := listOfCase(ctx, s, caseID, s.listPhotoDimensions)
	if err != nil {
		return CasePhotoDimensions{}, err
	}
	rows, err := s.db.QueryContext(ctx, `SELECT p.id FROM photos p WHERE p.case_id = ? AND (p.site_log_id IS NOT NULL OR p.punch_item_id IS NOT NULL) AND `+notByDesigner+` ORDER BY p.id`, caseID)
	if err != nil {
		return CasePhotoDimensions{}, fmt.Errorf("list photos sent by others: %w", err)
	}
	others, err := collectIDs(rows)
	return CasePhotoDimensions{Photos: photos, SentByOthers: nonNilIDs(others)}, err
}

func (s *Store) quickPhotoDimensions(input PhotoDimensionsInput) (quickInsert, error) {
	input, err := input.normalized()
	if err != nil {
		return nil, err
	}
	return recordedAs(func(ctx context.Context, tx *Tx, caseID int64) (int64, error) {
		return input.PhotoID, s.applyPhotoDimensions(ctx, tx, caseID, input)
	}), nil
}

func (s *Store) applyPhotoDimensions(ctx context.Context, tx *Tx, caseID int64, input PhotoDimensionsInput) error {
	if err := lockOwnPhoto(ctx, tx, caseID, input.PhotoID); err != nil {
		return err
	}
	stored, err := storedPhotoDimensions(ctx, tx, input.PhotoID)
	if err != nil {
		return err
	}
	if input.MeasurePhoto && !stored.MeasurePhoto {
		if err := ensureMeasurePhotoRoom(ctx, tx, caseID); err != nil {
			return err
		}
	}
	lines, err := input.on(stored.Lines)
	if err != nil {
		return err
	}
	if err := s.storePhotoDimensions(ctx, tx, caseID, PhotoDimensions{PhotoID: input.PhotoID, Space: input.Space, Lines: lines, MeasurePhoto: stored.MeasurePhoto || input.MeasurePhoto}); err != nil {
		return err
	}
	return touchCase(ctx, tx, caseID, s.timestamp())
}

func (s *Store) storePhotoDimensions(ctx context.Context, tx *Tx, caseID int64, item PhotoDimensions) error {
	if len(item.Lines) == 0 && !item.MeasurePhoto {
		_, err := tx.ExecContext(ctx, `DELETE FROM photo_dimensions WHERE photo_id = ?`, item.PhotoID)
		return err
	}
	lines, err := json.Marshal(item.Lines)
	if err != nil {
		return fmt.Errorf("encode dimension lines: %w", err)
	}
	now := s.timestamp()
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO photo_dimensions (photo_id, case_id, space, lines, measure_photo, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT (photo_id) DO UPDATE SET space = EXCLUDED.space, lines = EXCLUDED.lines, measure_photo = EXCLUDED.measure_photo, updated_at = EXCLUDED.updated_at`,
		item.PhotoID, caseID, item.Space, string(lines), item.MeasurePhoto, now, now); err != nil {
		return fmt.Errorf("store photo dimensions: %w", err)
	}
	return nil
}

func storedPhotoDimensions(ctx context.Context, tx *Tx, photoID int64) (PhotoDimensions, error) {
	stored, err := scanPhotoDimensions(tx.QueryRowContext(ctx, `SELECT `+photoDimensionColumns+` FROM photo_dimensions d WHERE d.photo_id = ?`, photoID))
	if errors.Is(err, sql.ErrNoRows) {
		return PhotoDimensions{}, nil
	}
	return stored, err
}

func lockOwnPhoto(ctx context.Context, tx *Tx, caseID, photoID int64) error {
	var byOther bool
	err := tx.QueryRowContext(ctx, `SELECT `+notByDesigner+` FROM photos p WHERE p.id = ? AND p.case_id = ? AND p.expense_id IS NULL FOR UPDATE OF p`, photoID, caseID).Scan(&byOther)
	if errors.Is(err, sql.ErrNoRows) {
		return fmt.Errorf("%w: photo %d does not belong to this case", ErrInvalid, photoID)
	}
	if err != nil {
		return fmt.Errorf("lock photo to measure: %w", err)
	}
	if byOther {
		return fmt.Errorf("%w: only photos taken by the designer can carry dimensions", ErrWrongState)
	}
	return nil
}

func ensureMeasurePhotoRoom(ctx context.Context, tx *Tx, caseID int64) error {
	var count int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM photo_dimensions WHERE case_id = ? AND measure_photo`, caseID).Scan(&count); err != nil {
		return fmt.Errorf("count measure photos: %w", err)
	}
	if count >= maxMeasurePhotos {
		return fmt.Errorf("%w: a case can have at most %d measure photos", ErrWrongState, maxMeasurePhotos)
	}
	return nil
}

func (s *Store) CopyPhotoDimensions(ctx context.Context, photoID int64, input PhotoDimensionsCopyInput) (PhotoDimensions, error) {
	copied := PhotoDimensions{PhotoID: photoID, Lines: []DimensionLine{}}
	photo, err := s.GetPhoto(ctx, photoID)
	if err != nil {
		return copied, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		for _, id := range []int64{photoID, input.FromPhotoID} {
			if err := lockOwnPhoto(ctx, tx, photo.CaseID, id); err != nil {
				return err
			}
		}
		from, err := storedPhotoDimensions(ctx, tx, input.FromPhotoID)
		if err != nil || len(from.Lines) == 0 {
			return err
		}
		copied.Space, copied.Lines = from.Space, from.Lines
		return s.storePhotoDimensions(ctx, tx, photo.CaseID, copied)
	})
	return copied, err
}

func (s *Store) DeletePhotoDimensions(ctx context.Context, photoID int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		if err := tx.QueryRowContext(ctx, `DELETE FROM photo_dimensions WHERE photo_id = ? RETURNING case_id`, photoID).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func movePhotoSpaces(ctx context.Context, tx *Tx, caseID int64, renamed map[string]string) error {
	for before, after := range renamed {
		if _, err := tx.ExecContext(ctx, `UPDATE photo_dimensions SET space = ? WHERE case_id = ? AND space = ?`, after, caseID, before); err != nil {
			return fmt.Errorf("move photo dimensions of a renamed room: %w", err)
		}
	}
	return nil
}

func (s *Store) CrewPhotoDimensions(ctx context.Context, caseID int64) ([]SharedPhotoDimensions, error) {
	shared := []SharedPhotoDimensions{}
	items, err := s.photoDimensionsWhere(ctx, oneCase(caseID), photoForCrews)
	for _, item := range items.of(caseID) {
		lines := slices.DeleteFunc(item.Lines, func(line DimensionLine) bool { return line.LengthCm == 0 })
		if len(lines) > 0 {
			shared = append(shared, SharedPhotoDimensions{PhotoID: item.PhotoID, Lines: lines})
		}
	}
	return shared, err
}
