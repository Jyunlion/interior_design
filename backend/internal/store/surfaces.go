package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

type SurfaceKind string

const (
	SurfaceFloor    SurfaceKind = "floor"
	SurfaceWall     SurfaceKind = "wall"
	SurfaceCeiling  SurfaceKind = "ceiling"
	SurfaceSkirting SurfaceKind = "skirting"
)

var surfaceKinds = []SurfaceKind{SurfaceFloor, SurfaceWall, SurfaceCeiling, SurfaceSkirting}

var surfaceNames = map[SurfaceKind]string{SurfaceFloor: "地板", SurfaceWall: "牆面", SurfaceCeiling: "天花", SurfaceSkirting: "踢腳"}

const (
	maxSurfacesAtOnce       = 200
	maxSurfacesPerCase      = 600
	maxSurfaceParts         = 6
	maxSurfacePartRunes     = 20
	maxSurfaceMaterialRunes = 60
	maxSurfaceWastePercent  = 50
	maxSurfaceKindRunes     = 120
	maxSurfaceAmount        = 100_000_000_000
)

type SurfaceFinishSpec struct {
	Part         string `json:"part"`
	WidthCm      int    `json:"widthCm"`
	HeightCm     int    `json:"heightCm"`
	SelectionID  int64  `json:"selectionId"`
	Material     string `json:"material"`
	WastePercent int    `json:"wastePercent"`
	Skipped      bool   `json:"skipped"`
}

type SurfaceInput struct {
	Space    string              `json:"space"`
	Surface  SurfaceKind         `json:"surface"`
	Finishes []SurfaceFinishSpec `json:"finishes"`
}

type SurfacesInput struct {
	Surfaces []SurfaceInput `json:"surfaces"`
}

type SurfaceFinish struct {
	ID      int64       `json:"id"`
	Space   string      `json:"space"`
	Surface SurfaceKind `json:"surface"`
	SurfaceFinishSpec
}

type SurfaceChoiceStatus string

const (
	SurfaceChoiceWaiting   SurfaceChoiceStatus = "waiting"
	SurfaceChoiceRejected  SurfaceChoiceStatus = "rejected"
	SurfaceChoiceUnsigned  SurfaceChoiceStatus = "unsigned"
	SurfaceChoiceConfirmed SurfaceChoiceStatus = "confirmed"
)

type SurfaceChoice struct {
	ID       int64               `json:"id"`
	Location string              `json:"location"`
	Item     string              `json:"item"`
	Spec     string              `json:"spec"`
	Trade    string              `json:"trade"`
	Options  int                 `json:"options"`
	Status   SurfaceChoiceStatus `json:"status"`
	PhotoID  int64               `json:"photoId,omitempty"`
}

type SurfaceSchedule struct {
	Rooms    []Measurement   `json:"rooms"`
	Choices  []SurfaceChoice `json:"choices"`
	Finishes []SurfaceFinish `json:"finishes"`
}

func (spec SurfaceFinishSpec) normalized(surface SurfaceKind) (SurfaceFinishSpec, error) {
	spec.Part, spec.Material = strings.TrimSpace(spec.Part), strings.TrimSpace(spec.Material)
	if spec.Skipped {
		spec.SelectionID, spec.Material, spec.WastePercent = 0, "", 0
	}
	if spec.SelectionID != 0 {
		spec.Material = ""
	}
	if tooLong(spec.Part, maxSurfacePartRunes) || tooLong(spec.Material, maxSurfaceMaterialRunes) {
		return spec, fmt.Errorf("%w: surface text is too long", ErrInvalid)
	}
	if spec.WastePercent < 0 || spec.WastePercent > maxSurfaceWastePercent {
		return spec, fmt.Errorf("%w: surface waste is out of range", ErrInvalid)
	}
	if spec.Part == "" {
		spec.WidthCm, spec.HeightCm = 0, 0
		return spec, nil
	}
	if surface == SurfaceSkirting {
		spec.HeightCm = 0
	}
	if spec.WidthCm < 1 || spec.WidthCm > maxMeasurementSideCm || (surface != SurfaceSkirting && spec.HeightCm < 1) || spec.HeightCm > maxMeasurementSideCm {
		return spec, fmt.Errorf("%w: surface part size is out of range", ErrInvalid)
	}
	return spec, nil
}

func (spec SurfaceFinishSpec) saysNothing() bool {
	return spec.Part == "" && spec.SelectionID == 0 && spec.Material == "" && !spec.Skipped
}

func (input SurfaceInput) normalized() (SurfaceInput, error) {
	input.Space = strings.TrimSpace(input.Space)
	if input.Space == "" || tooLong(input.Space, maxListSpaceRunes) {
		return input, fmt.Errorf("%w: a surface needs a space", ErrInvalid)
	}
	if surfaceNames[input.Surface] == "" {
		return input, fmt.Errorf("%w: unknown surface", ErrInvalid)
	}
	if len(input.Finishes) > maxSurfaceParts+1 {
		return input, fmt.Errorf("%w: too many surface parts", ErrInvalid)
	}
	finishes, parts := []SurfaceFinishSpec{}, map[string]bool{}
	for _, finish := range input.Finishes {
		spec, err := finish.normalized(input.Surface)
		if err != nil {
			return input, err
		}
		if parts[foldedText(spec.Part)] {
			return input, fmt.Errorf("%w: a surface part is listed twice", ErrInvalid)
		}
		parts[foldedText(spec.Part)] = true
		if !spec.saysNothing() {
			finishes = append(finishes, spec)
		}
	}
	input.Finishes = finishes
	return input, nil
}

func (input SurfacesInput) normalized() ([]SurfaceInput, error) {
	if len(input.Surfaces) == 0 || len(input.Surfaces) > maxSurfacesAtOnce {
		return nil, fmt.Errorf("%w: save 1 to 200 surfaces at once", ErrInvalid)
	}
	surfaces := make([]SurfaceInput, 0, len(input.Surfaces))
	for _, surface := range input.Surfaces {
		surface, err := surface.normalized()
		if err != nil {
			return nil, err
		}
		if slices.ContainsFunc(surfaces, func(other SurfaceInput) bool { return other.Space == surface.Space && other.Surface == surface.Surface }) {
			return nil, fmt.Errorf("%w: a surface is listed twice", ErrInvalid)
		}
		surfaces = append(surfaces, surface)
	}
	return surfaces, nil
}

func (s *Store) CaseSurfaces(ctx context.Context, caseID int64) (SurfaceSchedule, error) {
	var schedule SurfaceSchedule
	var selections []Selection
	var photos map[int64][]int64
	err := s.Together(ctx,
		readOf(&schedule.Rooms, caseID, s.ListMeasurements),
		func(ctx context.Context) (err error) {
			photos, err = photoIDsByOwner(ctx, s.db, photoOwnerSelection, oneCase(caseID))
			return err
		},
		func(ctx context.Context) (err error) {
			selections, err = s.bareSelections(ctx, caseID)
			return err
		},
		func(ctx context.Context) (err error) {
			schedule.Finishes, err = s.surfaceFinishes(ctx, caseID)
			return err
		})
	if err != nil {
		return SurfaceSchedule{}, err
	}
	for i, selection := range selections {
		selections[i].PhotoIDs = photos[selection.ID]
	}
	return schedule.withChoicesOf(selections), nil
}

func (schedule SurfaceSchedule) withChoicesOf(selections []Selection) SurfaceSchedule {
	schedule.Choices = surfaceChoices(selections)
	schedule.Finishes = pointAtChoices(schedule.Finishes, selections, schedule.Choices)
	return schedule
}

func (s *Store) bareSelections(ctx context.Context, caseID int64) ([]Selection, error) {
	selections, err := s.selectionsForCases(ctx, []int64{caseID})
	return selections.of(caseID), err
}

func (s *Store) surfaceFinishes(ctx context.Context, caseID int64) ([]SurfaceFinish, error) {
	finishes, err := s.listSurfaceFinishes(ctx, oneCase(caseID))
	return finishes.of(caseID), err
}

func (s *Store) listSurfaceFinishes(ctx context.Context, scope caseScope) (byCase[SurfaceFinish], error) {
	where, args := scope.filter("case_id")
	finishes := byCase[SurfaceFinish]{}
	err := eachRow(ctx, s.db, "surface finishes",
		`SELECT case_id, id, space, surface, part, width_cm, height_cm, COALESCE(selection_id, 0), material, waste_percent, skipped FROM case_surfaces WHERE `+where+`
		 ORDER BY (SELECT MIN(m.position) FROM case_measurements m WHERE m.case_id = case_surfaces.case_id AND m.name = case_surfaces.space), space, array_position(ARRAY['floor','wall','ceiling','skirting'], surface), part <> '', id`, args,
		func(row rowScanner) error {
			var caseID int64
			var finish SurfaceFinish
			err := row.Scan(&caseID, &finish.ID, &finish.Space, &finish.Surface, &finish.Part, &finish.WidthCm, &finish.HeightCm, &finish.SelectionID, &finish.Material, &finish.WastePercent, &finish.Skipped)
			finishes.add(caseID, finish)
			return err
		})
	return finishes, err
}

func surfaceChoices(selections []Selection) []SurfaceChoice {
	choices, listed := []SurfaceChoice{}, map[selectionPlace]bool{}
	places := selectionProgressByPlace(selections)
	for _, selection := range selections {
		place := selection.place()
		progress := places[place]
		if listed[place] {
			continue
		}
		shown, status := selection, SurfaceChoiceWaiting
		switch {
		case progress.hasDraft && !progress.changing() && selection.Status != SelectionDraft:
			continue
		case progress.hasDraft && !progress.changing():
		case progress.needsNewOptions():
			shown, status = *progress.rejected, SurfaceChoiceRejected
		case progress.confirmed == nil:
			continue
		case progress.confirmed.priceUnsigned():
			shown, status = *progress.confirmed, SurfaceChoiceUnsigned
		default:
			shown, status = *progress.confirmed, SurfaceChoiceConfirmed
		}
		listed[place] = true
		options := 1
		if status == SurfaceChoiceWaiting {
			options = countDrafts(selections, place)
		}
		choice := SurfaceChoice{ID: shown.ID, Location: shown.Location, Item: shown.Item, Spec: shown.Spec, Trade: shown.Trade, Options: options, Status: status}
		if len(shown.PhotoIDs) > 0 && (status == SurfaceChoiceConfirmed || status == SurfaceChoiceUnsigned) {
			choice.PhotoID = shown.PhotoIDs[0]
		}
		choices = append(choices, choice)
	}
	return choices
}

func countDrafts(selections []Selection, place selectionPlace) int {
	drafts := 0
	for _, selection := range selections {
		if selection.Status == SelectionDraft && selection.place() == place {
			drafts++
		}
	}
	return drafts
}

func pointAtChoices(finishes []SurfaceFinish, selections []Selection, choices []SurfaceChoice) []SurfaceFinish {
	places, chosen := placesByID(selections), map[selectionPlace]int64{}
	for _, choice := range choices {
		chosen[selectionPlace{location: choice.Location, item: choice.Item}] = choice.ID
	}
	for i, finish := range finishes {
		if finish.SelectionID != 0 {
			finishes[i].SelectionID = chosen[places[finish.SelectionID]]
		}
	}
	return finishes
}

func placesByID(selections []Selection) map[int64]selectionPlace {
	places := make(map[int64]selectionPlace, len(selections))
	for _, selection := range selections {
		places[selection.ID] = selection.place()
	}
	return places
}

func surfacesByPlace(finishes []SurfaceFinish, selections []Selection) map[selectionPlace][]string {
	places, covered := placesByID(selections), map[selectionPlace][]string{}
	for _, finish := range finishes {
		if finish.SelectionID == 0 {
			continue
		}
		place := places[finish.SelectionID]
		covered[place] = append(covered[place], finish.coverage(finishes))
	}
	return covered
}

func (finish SurfaceFinish) coverage(all []SurfaceFinish) string {
	name := finish.Space + " " + surfaceNames[finish.Surface]
	if finish.Part != "" {
		return name + "（" + finish.Part + "）"
	}
	others := []string{}
	for _, other := range all {
		if other.Space == finish.Space && other.Surface == finish.Surface && other.Part != "" {
			others = append(others, other.Part)
		}
	}
	if len(others) == 0 {
		return name
	}
	return name + "（不含" + strings.Join(others, "、") + "）"
}

func (s *Store) SaveSurfaces(ctx context.Context, caseID int64, input SurfacesInput) (SurfaceSchedule, error) {
	surfaces, err := input.normalized()
	if err != nil {
		return SurfaceSchedule{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := lockCase(ctx, tx, caseID); err != nil {
			return err
		}
		if err := ensureCaseSelections(ctx, tx, caseID, surfaces); err != nil {
			return err
		}
		now := s.timestamp()
		if err := replaceSurfaces(ctx, tx, caseID, surfaces, now); err != nil {
			return err
		}
		var listed int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM case_surfaces WHERE case_id = ?`, caseID).Scan(&listed); err != nil {
			return fmt.Errorf("count surfaces: %w", err)
		}
		if listed > maxSurfacesPerCase {
			return fmt.Errorf("%w: too many surface parts", ErrInvalid)
		}
		return touchCase(ctx, tx, caseID, now)
	})
	if err != nil {
		return SurfaceSchedule{}, err
	}
	return answer(s, SurfaceSchedule{}, func() (SurfaceSchedule, error) { return s.CaseSurfaces(ctx, caseID) })
}

type surfaceRow struct {
	Space   string      `json:"space"`
	Surface SurfaceKind `json:"surface"`
	SurfaceFinishSpec
}

func replaceSurfaces(ctx context.Context, tx *Tx, caseID int64, surfaces []SurfaceInput, now string) error {
	spaces, kinds, rows := make([]string, len(surfaces)), make([]string, len(surfaces)), []surfaceRow{}
	for i, surface := range surfaces {
		spaces[i], kinds[i] = surface.Space, string(surface.Surface)
		for _, finish := range surface.Finishes {
			rows = append(rows, surfaceRow{Space: surface.Space, Surface: surface.Surface, SurfaceFinishSpec: finish})
		}
	}
	tx.later(`DELETE FROM case_surfaces WHERE case_id = ? AND (space, surface) IN (SELECT * FROM unnest(CAST(? AS TEXT[]), CAST(? AS TEXT[])))`, caseID, spaces, kinds)
	encoded, err := json.Marshal(rows)
	if err != nil {
		return fmt.Errorf("encode surfaces: %w", err)
	}
	tx.later(`INSERT INTO case_surfaces (case_id, space, surface, part, width_cm, height_cm, selection_id, material, waste_percent, skipped, created_at)
		 SELECT ?, f.space, f.surface, f.part, f."widthCm", f."heightCm", NULLIF(f."selectionId", 0), f.material, f."wastePercent", f.skipped, ?
		 FROM ROWS FROM (jsonb_to_recordset(CAST(? AS JSONB)) AS (space TEXT, surface TEXT, part TEXT, "widthCm" INTEGER, "heightCm" INTEGER, "selectionId" BIGINT, material TEXT, "wastePercent" INTEGER, skipped BOOLEAN))
		   WITH ORDINALITY f(space, surface, part, "widthCm", "heightCm", "selectionId", material, "wastePercent", skipped, position)
		 ORDER BY f.position`, caseID, now, string(encoded))
	return nil
}

func ensureCaseSelections(ctx context.Context, tx *Tx, caseID int64, surfaces []SurfaceInput) error {
	chosen := []int64{}
	for _, surface := range surfaces {
		for _, finish := range surface.Finishes {
			if finish.SelectionID != 0 && !slices.Contains(chosen, finish.SelectionID) {
				chosen = append(chosen, finish.SelectionID)
			}
		}
	}
	var found int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM material_selections WHERE id = ANY(?) AND case_id = ?`, chosen, caseID).Scan(&found); err != nil {
		return fmt.Errorf("find selections for surfaces: %w", err)
	}
	if found != len(chosen) {
		return fmt.Errorf("%w: the selection for this surface is gone", ErrInvalid)
	}
	return nil
}

func keepSurfacesOfPlace(ctx context.Context, tx *Tx, selectionID int64) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE case_surfaces SET selection_id = (SELECT MAX(other.id) FROM material_selections s JOIN material_selections other ON `+selectionSamePlace+` AND other.id <> s.id WHERE s.id = ?)
		 WHERE selection_id = ?`, selectionID, selectionID); err != nil {
		return fmt.Errorf("point surfaces at the remaining options: %w", err)
	}
	return nil
}

func renamedRooms(before, after []Measurement) map[string]string {
	size := func(room Measurement) [3]int { return [3]int{room.LengthCm, room.WidthCm, room.HeightCm} }
	only := func(rooms, others []Measurement) map[[3]int][]string {
		names := map[[3]int][]string{}
		for _, room := range rooms {
			if !slices.ContainsFunc(others, func(other Measurement) bool { return other.Name == room.Name }) {
				names[size(room)] = append(names[size(room)], room.Name)
			}
		}
		return names
	}
	renamed, added := map[string]string{}, only(after, before)
	for dimensions, gone := range only(before, after) {
		if len(gone) == 1 && len(added[dimensions]) == 1 {
			renamed[gone[0]] = added[dimensions][0]
		}
	}
	return renamed
}

func moveSurfaces(ctx context.Context, tx *Tx, caseID int64, renamed map[string]string) error {
	for before, after := range renamed {
		if _, err := tx.ExecContext(ctx,
			`UPDATE case_surfaces SET space = ? WHERE case_id = ? AND space = ? AND NOT EXISTS (SELECT 1 FROM case_surfaces taken WHERE taken.case_id = ? AND taken.space = ?)`,
			after, caseID, before, caseID, after); err != nil {
			return fmt.Errorf("move surfaces of a renamed room: %w", err)
		}
	}
	return nil
}
