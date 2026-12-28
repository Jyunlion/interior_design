package store

import (
	"context"
	"database/sql"
	"fmt"
	"io"
	"log/slog"
	"maps"
	"math"
	"slices"
	"strings"
)

type PlanPinKind string

const (
	PlanOutlet    PlanPinKind = "outlet"
	PlanCabinet   PlanPinKind = "cabinet"
	PlanSelection PlanPinKind = "selection"
	PlanPunch     PlanPinKind = "punch"
	PlanPhoto     PlanPinKind = "photo"
	PlanNote      PlanPinKind = "note"
)

const (
	maxPinsPerDrawing   = 300
	maxPlanPinNoteRunes = 100
	maxPlanPage         = 999
)

type planPinTarget struct {
	table  string
	column string
}

var planPinTargets = map[PlanPinKind]planPinTarget{
	PlanOutlet:    {table: "case_outlets", column: "outlet_id"},
	PlanCabinet:   {table: "case_cabinets", column: "cabinet_id"},
	PlanSelection: {table: "material_selections", column: "selection_id"},
	PlanPunch:     {table: "punch_items", column: "punch_item_id"},
	PlanPhoto:     {table: "photos", column: "photo_id"},
}

type PlanPinInput struct {
	Kind   PlanPinKind `json:"kind"`
	ItemID int64       `json:"itemId"`
	Note   string      `json:"note"`
	X      float64     `json:"x"`
	Y      float64     `json:"y"`
}

type PlanPinChangeInput struct {
	Note string  `json:"note"`
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
}

type PlanPin struct {
	ID     int64       `json:"id"`
	Number int         `json:"number"`
	Kind   PlanPinKind `json:"kind"`
	ItemID int64       `json:"itemId,omitempty"`
	Note   string      `json:"note,omitempty"`
	X      float64     `json:"x"`
	Y      float64     `json:"y"`

	groupID int64
	place   selectionPlace
}

type planDrawing struct {
	caseID  int64
	groupID int64
}

func checkPlanSpot(x, y float64) error {
	for _, share := range []float64{x, y} {
		if math.IsNaN(share) || share < 0 || share > 1 {
			return fmt.Errorf("%w: pin is outside the drawing", ErrInvalid)
		}
	}
	return nil
}

func checkPlanNote(kind PlanPinKind, note string) error {
	switch {
	case kind == PlanNote && note == "":
		return fmt.Errorf("%w: pin note is required", ErrInvalid)
	case kind != PlanNote && note != "":
		return fmt.Errorf("%w: only a note pin has text", ErrInvalid)
	case tooLong(note, maxPlanPinNoteRunes):
		return fmt.Errorf("%w: pin note is too long", ErrInvalid)
	}
	return nil
}

func (input PlanPinInput) normalized() (PlanPinInput, error) {
	input.Note = strings.TrimSpace(input.Note)
	if _, known := planPinTargets[input.Kind]; known != (input.ItemID != 0) || (!known && input.Kind != PlanNote) {
		return input, fmt.Errorf("%w: pin does not say what it marks", ErrInvalid)
	}
	if err := checkPlanNote(input.Kind, input.Note); err != nil {
		return input, err
	}
	return input, checkPlanSpot(input.X, input.Y)
}

func lockPlanDrawing(ctx context.Context, tx *Tx, documentID int64) (planDrawing, error) {
	var drawing planDrawing
	var category DocumentCategory
	var latest bool
	err := tx.QueryRowContext(ctx,
		`SELECT case_id, group_id, category, version = (SELECT MAX(version) FROM case_documents newest WHERE newest.group_id = case_documents.group_id)
		 FROM case_documents WHERE id = ? FOR UPDATE`, documentID).Scan(&drawing.caseID, &drawing.groupID, &category, &latest)
	if err != nil {
		return drawing, notFoundIfNoRows(err)
	}
	if category != DocumentDrawing {
		return drawing, fmt.Errorf("%w: only drawings can carry pins", ErrInvalid)
	}
	if !latest {
		return drawing, fmt.Errorf("%w: a newer drawing has been uploaded", ErrWrongState)
	}
	return drawing, nil
}

func (s *Store) changePlan(ctx context.Context, documentID int64, change func(*Tx, planDrawing) error) (DrawingPlan, error) {
	var drawing planDrawing
	err := s.inTx(ctx, func(tx *Tx) error {
		var err error
		if drawing, err = lockPlanDrawing(ctx, tx, documentID); err != nil {
			return err
		}
		if err := change(tx, drawing); err != nil {
			return err
		}
		return touchCase(ctx, tx, drawing.caseID, s.timestamp())
	})
	if err != nil {
		return DrawingPlan{}, err
	}
	return answer(s, DrawingPlan{}, func() (DrawingPlan, error) { return s.DrawingPlan(ctx, drawing.caseID, drawing.groupID) })
}

func (s *Store) changePins(ctx context.Context, documentID int64, change func(*Tx, planDrawing) error) (DrawingPlan, error) {
	return s.changePlan(ctx, documentID, func(tx *Tx, drawing planDrawing) error {
		if err := holdCrewPins(ctx, tx, drawing.caseID, drawing.groupID); err != nil {
			return err
		}
		return change(tx, drawing)
	})
}

func (s *Store) AddPlanPin(ctx context.Context, documentID int64, input PlanPinInput) (DrawingPlan, error) {
	return s.AddPlanPins(ctx, documentID, []PlanPinInput{input})
}

func (s *Store) AddPlanPins(ctx context.Context, documentID int64, inputs []PlanPinInput) (DrawingPlan, error) {
	pins := make([]PlanPinInput, len(inputs))
	for i, input := range inputs {
		pin, err := input.normalized()
		if err != nil {
			return DrawingPlan{}, err
		}
		pins[i] = pin
	}
	return s.changePins(ctx, documentID, func(tx *Tx, drawing planDrawing) error {
		var count, number int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*), COALESCE(MAX(number), 0) FROM plan_pins WHERE drawing_group_id = ?`, drawing.groupID).Scan(&count, &number); err != nil {
			return fmt.Errorf("number plan pin: %w", err)
		}
		if count+len(pins) > maxPinsPerDrawing {
			return fmt.Errorf("%w: this drawing has too many pins", ErrInvalid)
		}
		return s.insertPlanPins(ctx, tx, drawing, number+1, pins)
	})
}

func (s *Store) insertPlanPins(ctx context.Context, tx *Tx, drawing planDrawing, from int, pins []PlanPinInput) error {
	kinds := slices.Sorted(maps.Keys(planPinTargets))
	columns, places := "", strings.Repeat(", ?", 9)
	for _, kind := range kinds {
		target := planPinTargets[kind]
		columns, places = columns+", "+target.column, places+`, (SELECT id FROM `+target.table+` WHERE id = ? AND case_id = ?)`
	}
	rows, now := make([][]any, len(pins)), s.timestamp()
	for i, pin := range pins {
		rows[i] = []any{drawing.caseID, drawing.groupID, from + i, pin.Kind, pin.Note, pin.X, pin.Y, now, now}
		for _, kind := range kinds {
			itemID := int64(0)
			if pin.Kind == kind {
				itemID = pin.ItemID
			}
			rows[i] = append(rows[i], itemID, drawing.caseID)
		}
	}
	marked, err := addRowsReturning(ctx, tx, "plan pins", `plan_pins (case_id, drawing_group_id, number, kind, note, x, y, created_at, updated_at`+columns+`)`, `(`+strings.TrimPrefix(places, ", ")+`)`,
		`COALESCE(outlet_id, cabinet_id, selection_id, punch_item_id, photo_id, 0)`, rows)
	if err != nil {
		return err
	}
	for i, pin := range pins {
		if pin.Kind != PlanNote && marked[i] == 0 {
			return fmt.Errorf("%w: pinned item does not belong to this case", ErrInvalid)
		}
	}
	return nil
}

func (s *Store) placedPin(ctx context.Context, pinID int64) (documentID int64, kind PlanPinKind, err error) {
	err = s.db.QueryRowContext(ctx,
		`SELECT d.id, p.kind FROM plan_pins p JOIN case_documents d ON d.group_id = p.drawing_group_id WHERE p.id = ? ORDER BY d.version DESC LIMIT 1`, pinID).Scan(&documentID, &kind)
	return documentID, kind, notFoundIfNoRows(err)
}

func (s *Store) changePin(ctx context.Context, documentID int64, change func(*Tx) (sql.Result, error)) (DrawingPlan, error) {
	return s.changePins(ctx, documentID, func(tx *Tx, _ planDrawing) error {
		result, err := change(tx)
		if err != nil {
			return fmt.Errorf("change plan pin: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return ErrNotFound
		}
		return nil
	})
}

func (s *Store) ChangePlanPin(ctx context.Context, pinID int64, input PlanPinChangeInput) (DrawingPlan, error) {
	input.Note = strings.TrimSpace(input.Note)
	if err := checkPlanSpot(input.X, input.Y); err != nil {
		return DrawingPlan{}, err
	}
	documentID, kind, err := s.placedPin(ctx, pinID)
	if err != nil {
		return DrawingPlan{}, err
	}
	if err := checkPlanNote(kind, input.Note); err != nil {
		return DrawingPlan{}, err
	}
	return s.changePin(ctx, documentID, func(tx *Tx) (sql.Result, error) {
		return tx.ExecContext(ctx, `UPDATE plan_pins SET x = ?, y = ?, note = ?, updated_at = ? WHERE id = ?`, input.X, input.Y, input.Note, s.timestamp(), pinID)
	})
}

func (s *Store) DeletePlanPin(ctx context.Context, pinID int64) (DrawingPlan, error) {
	documentID, _, err := s.placedPin(ctx, pinID)
	if err != nil {
		return DrawingPlan{}, err
	}
	return s.changePin(ctx, documentID, func(tx *Tx) (sql.Result, error) {
		return tx.ExecContext(ctx, `DELETE FROM plan_pins WHERE id = ?`, pinID)
	})
}

func (s *Store) MarkPlanPinsChecked(ctx context.Context, documentID int64) (DrawingPlan, error) {
	return s.changePlan(ctx, documentID, func(tx *Tx, _ planDrawing) error {
		tx.later(`UPDATE case_documents SET pins_unchecked = FALSE WHERE id = ?`, documentID)
		tx.later(releaseCheckedPins, documentID)
		return nil
	})
}

type PlanImageInput struct {
	Page        int
	Pages       int
	OnlyMissing bool
	ContentType string
}

func (s *Store) fillPlan(ctx context.Context, documentID int64, change func(*Tx, planDrawing) error) (DrawingPlan, error) {
	var drawing planDrawing
	err := s.inTx(ctx, func(tx *Tx) error {
		var err error
		if drawing, err = lockPlanDrawing(ctx, tx, documentID); err != nil {
			return err
		}
		return change(tx, drawing)
	})
	if err != nil {
		return DrawingPlan{}, err
	}
	return s.DrawingPlan(ctx, drawing.caseID, drawing.groupID)
}

func (s *Store) SavePlanImage(ctx context.Context, documentID int64, input PlanImageInput, data io.Reader) (DrawingPlan, error) {
	if input.Page < 0 || input.Page > maxPlanPage || input.Pages < 0 {
		return DrawingPlan{}, fmt.Errorf("%w: drawing page is out of range", ErrInvalid)
	}
	contentType := input.ContentType
	extension := allowedDocumentTypes[contentType]
	if extension == "" || !strings.HasPrefix(contentType, "image/") {
		return DrawingPlan{}, fmt.Errorf("%w: plan must be an image", ErrInvalid)
	}
	content, err := readPhoto(data)
	if err != nil {
		return DrawingPlan{}, err
	}
	if err := checkDocumentContent(contentType, content); err != nil {
		return DrawingPlan{}, err
	}
	token, err := randomToken()
	if err != nil {
		return DrawingPlan{}, err
	}
	fileName := "plan-" + token + extension
	if err := s.photos.Put(ctx, fileName, contentType, content); err != nil {
		return DrawingPlan{}, fmt.Errorf("store plan image: %w", err)
	}
	unused := fileName
	change := s.changePins
	if input.OnlyMissing {
		change = s.fillPlan
	}
	plan, err := change(ctx, documentID, func(tx *Tx, drawing planDrawing) error {
		var replaced string
		if err := tx.QueryRowContext(ctx, `SELECT plan_file FROM case_documents WHERE id = ?`, documentID).Scan(&replaced); err != nil {
			return fmt.Errorf("find plan image: %w", err)
		}
		if input.OnlyMissing && replaced != "" {
			return nil
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE case_documents SET plan_file = ?, plan_page = ?, plan_pages = GREATEST(plan_pages, ?), pins_unchecked = EXISTS (SELECT 1 FROM plan_pins WHERE drawing_group_id = ?) WHERE id = ?`,
			fileName, input.Page, min(input.Pages, maxPlanPage), drawing.groupID, documentID); err != nil {
			return fmt.Errorf("save plan image: %w", err)
		}
		unused = replaced
		return nil
	})
	if unused != "" {
		if deleteErr := s.photos.Delete(context.WithoutCancel(ctx), unused); deleteErr != nil {
			slog.Warn("delete unused plan image", "document", documentID, "error", deleteErr)
		}
	}
	return plan, err
}

func (s *Store) OpenPlanImage(ctx context.Context, document CaseDocument) (io.ReadCloser, int64, string, error) {
	switch {
	case document.planFile != "":
		reader, size, err := s.OpenDocument(ctx, CaseDocument{fileName: document.planFile})
		return reader, size, planImageType(document.planFile), err
	case strings.HasPrefix(document.ContentType, "image/"):
		reader, size, err := s.OpenDocument(ctx, document)
		return reader, size, document.ContentType, err
	default:
		return nil, 0, "", ErrNotFound
	}
}

func planImageType(fileName string) string {
	for contentType, extension := range allowedDocumentTypes {
		if strings.HasSuffix(fileName, extension) {
			return contentType
		}
	}
	return "image/jpeg"
}

func (d CaseDocument) planImage() string {
	switch {
	case d.planFile != "":
		return contentHash(d.planFile)[:8]
	case strings.HasPrefix(d.ContentType, "image/"):
		return "original"
	default:
		return ""
	}
}

const planPinColumns = `p.id, p.drawing_group_id, p.number, p.kind, COALESCE(p.outlet_id, p.cabinet_id, p.selection_id, p.punch_item_id, p.photo_id, 0), p.note, p.x, p.y,
	COALESCE(s.location, ''), COALESCE(s.item, '')`

func (s *Store) CasePlanPins(ctx context.Context, caseID int64) ([]PlanPin, error) {
	pins := []PlanPin{}
	err := eachRow(ctx, s.db, "plan pins",
		`SELECT `+planPinColumns+` FROM plan_pins p LEFT JOIN material_selections s ON s.id = p.selection_id WHERE p.case_id = ? ORDER BY p.drawing_group_id, p.number`, []any{caseID},
		func(row rowScanner) error {
			pin, err := scanPlanPin(row)
			pins = append(pins, pin)
			return err
		})
	return pins, err
}

func scanPlanPin(row rowScanner, also ...any) (PlanPin, error) {
	var pin PlanPin
	err := row.Scan(append([]any{&pin.ID, &pin.groupID, &pin.Number, &pin.Kind, &pin.ItemID, &pin.Note, &pin.X, &pin.Y, &pin.place.location, &pin.place.item}, also...)...)
	return pin, err
}

func deletePinsOfRemovedDrawing(ctx context.Context, tx *Tx, groupID int64) error {
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM plan_pins WHERE drawing_group_id = ? AND NOT EXISTS (SELECT 1 FROM case_documents d WHERE d.group_id = ?)`, groupID, groupID); err != nil {
		return fmt.Errorf("delete pins of drawing: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM plan_pin_holds WHERE drawing_group_id = ? AND NOT EXISTS (SELECT 1 FROM case_documents d WHERE d.group_id = ?)`, groupID, groupID); err != nil {
		return fmt.Errorf("delete held pins of drawing: %w", err)
	}
	return nil
}

func keepPinsOfPlace(ctx context.Context, tx *Tx, selectionID int64) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE plan_pins SET selection_id = kept.id
		 FROM (SELECT MIN(other.id) AS id FROM material_selections s JOIN material_selections other ON `+selectionSamePlace+` AND other.id <> s.id WHERE s.id = ?) kept
		 WHERE plan_pins.selection_id = ? AND kept.id IS NOT NULL`, selectionID, selectionID); err != nil {
		return fmt.Errorf("point pins at the remaining options: %w", err)
	}
	return nil
}

func latestDrawings(documents []CaseDocument) []CaseDocument {
	return slices.DeleteFunc(slices.Clone(documents), func(document CaseDocument) bool {
		return !document.Latest || document.Category != DocumentDrawing
	})
}
