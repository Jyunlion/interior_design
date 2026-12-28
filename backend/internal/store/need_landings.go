package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type LandingKind string

const (
	LandingSelection LandingKind = "selection"
	LandingCabinet   LandingKind = "cabinet"
	LandingOutlet    LandingKind = "outlet"
	LandingLight     LandingKind = "light"
	LandingDoor      LandingKind = "door"
	LandingAircon    LandingKind = "aircon"
	LandingItem      LandingKind = "item"
	LandingWish      LandingKind = "wish"
	LandingDrawing   LandingKind = "drawing"
)

const (
	maxNeedLandings    = 20
	selectionNotWanted = "業主都不要，要再找"
)

const landingStands = `CASE l.kind
	WHEN '` + string(LandingSelection) + `' THEN EXISTS (SELECT 1 FROM material_selections t WHERE t.case_id = l.case_id AND (t.id = l.target_id OR (t.location = l.space AND t.item = l.name)))
	WHEN '` + string(LandingCabinet) + `' THEN EXISTS (SELECT 1 FROM case_cabinets t WHERE t.id = l.target_id AND t.case_id = l.case_id)
	WHEN '` + string(LandingOutlet) + `' THEN EXISTS (SELECT 1 FROM case_outlets t WHERE t.id = l.target_id AND t.case_id = l.case_id)
	WHEN '` + string(LandingLight) + `' THEN EXISTS (SELECT 1 FROM case_lights t WHERE t.id = l.target_id AND t.case_id = l.case_id)
	WHEN '` + string(LandingDoor) + `' THEN EXISTS (SELECT 1 FROM case_doors t WHERE t.id = l.target_id AND t.case_id = l.case_id)
	WHEN '` + string(LandingAircon) + `' THEN EXISTS (SELECT 1 FROM case_aircons t WHERE t.id = l.target_id AND t.case_id = l.case_id)
	WHEN '` + string(LandingItem) + `' THEN EXISTS (SELECT 1 FROM client_supplied_items t WHERE t.id = l.target_id AND t.case_id = l.case_id)
	WHEN '` + string(LandingDrawing) + `' THEN EXISTS (SELECT 1 FROM case_documents t WHERE t.group_id = l.target_id AND t.case_id = l.case_id)
	ELSE EXISTS (SELECT 1 FROM material_selections t WHERE t.case_id = l.case_id AND t.location = l.space AND t.item = l.name)
		OR EXISTS (SELECT 1 FROM client_supplied_items t WHERE t.case_id = l.case_id AND t.name IN (l.name, TRIM(l.space || ' ' || l.name)))
		OR EXISTS (SELECT 1 FROM cases c, jsonb_array_elements(CAST(NULLIF(c.furnishing_plan, '') AS jsonb)) wish WHERE c.id = l.case_id AND wish ->> 'space' = l.space AND wish ->> 'name' = l.name)
	END`

const landingsOfNeed = `EXISTS (SELECT 1 FROM need_landings l WHERE l.need_id = client_needs.id)`

const needStatusNow = `(CASE WHEN status = '` + string(NeedPlanned) + `' AND ` + landingsOfNeed + `
	AND NOT EXISTS (SELECT 1 FROM need_landings l WHERE l.need_id = client_needs.id AND ` + landingStands + `) THEN '` + string(NeedOpen) + `' ELSE status END)`

type NeedLandingInput struct {
	Kind  LandingKind `json:"kind"`
	ID    int64       `json:"id"`
	Space string      `json:"space"`
	Name  string      `json:"name"`
}

type LandingThing struct {
	Kind       LandingKind `json:"kind"`
	ID         int64       `json:"id"`
	Space      string      `json:"space"`
	Name       string      `json:"name"`
	Facts      []string    `json:"facts"`
	Furnishing bool        `json:"furnishing,omitempty"`
}

type NeedLanding struct {
	ID         int64       `json:"id"`
	NeedID     int64       `json:"needId"`
	CaseID     int64       `json:"-"`
	Kind       LandingKind `json:"kind"`
	TargetID   int64       `json:"targetId"`
	Space      string      `json:"space"`
	Name       string      `json:"name"`
	Facts      []string    `json:"facts"`
	Gone       bool        `json:"gone,omitempty"`
	Was        []string    `json:"was,omitempty"`
	Now        []string    `json:"now,omitempty"`
	Furnishing bool        `json:"furnishing,omitempty"`
}

type NeedLeft struct {
	ID    int64  `json:"id"`
	Space string `json:"space"`
	Text  string `json:"text"`
	Lost  bool   `json:"lost,omitempty"`
}

type needsLanding struct {
	Left     []NeedLeft `json:"left"`
	Unlinked int        `json:"unlinked"`
}

const confirmedMustsLanding = `(SELECT json_build_object(
		'left', COALESCE(json_agg(json_build_object('id', need.id, 'space', need.space, 'text', need.text, 'lost', need.lost) ORDER BY need.id) FILTER (WHERE need.now = '` + string(NeedOpen) + `'), '[]'),
		'unlinked', COUNT(*) FILTER (WHERE need.now = '` + string(NeedPlanned) + `' AND NOT need.linked))
	FROM (SELECT id, space, text, ` + needStatusNow + ` AS now, status = '` + string(NeedPlanned) + `' AS lost, ` + landingsOfNeed + ` AS linked FROM client_needs
		WHERE case_id = c.id AND priority = '` + string(NeedMust) + `' AND id IN (SELECT CAST(line ->> 'id' AS BIGINT) FROM jsonb_array_elements(
			(SELECT CAST(lines AS jsonb) FROM client_need_confirmations WHERE case_id = c.id ORDER BY version DESC LIMIT 1)) line)) need)`

func numbered(label string, value *int, unit string) string {
	if value == nil {
		return ""
	}
	return strings.TrimSpace(fmt.Sprintf("%s %d%s", label, *value, unit))
}

func times(quantity int) string {
	return fmt.Sprintf("×%d", quantity)
}

func written(facts ...string) []string {
	return slices.DeleteFunc(facts, func(fact string) bool { return strings.TrimSpace(fact) == "" })
}

func namedByUse(use, kind string) string {
	if use == "" {
		return kind
	}
	return use + " " + kind
}

func cabinetLanding(id int64, spec CabinetSpec) LandingThing {
	thing := LandingThing{Kind: LandingCabinet, ID: id, Space: spec.Space, Name: spec.Name, Facts: []string{}}
	if spec.Kind == CabinetRequested {
		return thing
	}
	height := numbered("高", spec.HeightCm, " cm")
	if spec.ToCeiling {
		height = "高到頂"
	}
	thing.Facts = written(string(spec.Kind), string(spec.Form), numbered("寬", spec.WidthCm, " cm"), numbered("深", spec.DepthCm, " cm"), height,
		labelled("門板：", spec.Door), labelled("板材：", spec.Board), labelled("五金：", spec.Hardware), labelled("內部：", spec.Interior))
	return thing
}

func outletLanding(id int64, spec OutletSpec) LandingThing {
	return LandingThing{Kind: LandingOutlet, ID: id, Space: spec.Space, Name: namedByUse(spec.Purpose, spec.Kind), Facts: written(times(spec.Quantity), numbered("離地", spec.HeightCm, " cm"))}
}

func lightLanding(id int64, spec LightSpec) LandingThing {
	return LandingThing{Kind: LandingLight, ID: id, Space: spec.Space, Name: namedByUse(spec.Purpose, spec.Kind),
		Facts: written(times(spec.Quantity), numbered("長", spec.LengthCm, " cm"), numbered("", spec.Watts, "W"), numbered("", spec.Kelvin, "K"), spec.Model)}
}

func doorLanding(id int64, spec DoorSpec) LandingThing {
	return LandingThing{Kind: LandingDoor, ID: id, Space: spec.Space, Name: namedByUse(spec.Place, spec.Kind),
		Facts: written(times(spec.Quantity), numbered("寬", spec.WidthCm, " cm"), numbered("高", spec.HeightCm, " cm"), spec.Opening, spec.Swing, spec.Finish, labelled("鎖：", spec.Lock), labelled("門止：", spec.Stopper))}
}

func airconLanding(id int64, spec AirconSpec) LandingThing {
	return LandingThing{Kind: LandingAircon, ID: id, Space: spec.Space, Name: namedByUse(spec.Place, spec.Kind),
		Facts: written(times(spec.Quantity), coolingText(spec.CoolingW), labelled("室外機：", spec.Outdoor), spec.Drain, spec.Power)}
}

type landingItem struct {
	Name     string `json:"name"`
	Quantity int    `json:"quantity"`
	Brand    string `json:"brand"`
	Note     string `json:"note"`
	WidthMm  int    `json:"widthMm"`
	DepthMm  int    `json:"depthMm"`
	HeightMm int    `json:"heightMm"`
}

func itemLanding(id int64, item landingItem) LandingThing {
	size := ClientItem{Size: ClientItemSize{ClientItemSpec: ClientItemSpec{WidthMm: item.WidthMm, DepthMm: item.DepthMm, HeightMm: item.HeightMm}}}.SizeText()
	return LandingThing{Kind: LandingItem, ID: id, Name: item.Name, Facts: written(times(item.Quantity), item.Brand, item.Note, size), Furnishing: true}
}

type landingSelection struct {
	Location    string          `json:"location"`
	Item        string          `json:"item"`
	Spec        string          `json:"spec"`
	Trade       string          `json:"trade"`
	Status      SelectionStatus `json:"status"`
	ConfirmedAt *time.Time      `json:"confirmedAt"`
	RejectedAt  *time.Time      `json:"rejectedAt"`
}

type landingDrawing struct {
	Title   string `json:"title"`
	Version int64  `json:"version"`
}

func selectionLandings(selections []Selection) []LandingThing {
	things, listed := []LandingThing{}, map[selectionPlace]bool{}
	places := selectionProgressByPlace(selections)
	for _, selection := range selections {
		place := selection.place()
		if listed[place] {
			continue
		}
		listed[place] = true
		thing := LandingThing{Kind: LandingSelection, ID: selection.ID, Space: place.location, Name: place.item, Facts: []string{}, Furnishing: domain.FurnishingFitOf(selection.Trade, place.item) == domain.FurnishingYes}
		switch progress := places[place]; {
		case progress.needsNewOptions():
			thing.Facts = []string{selectionNotWanted}
		case progress.confirmed != nil && !progress.undecided():
			thing.ID, thing.Facts = progress.confirmed.ID, []string{"選定：" + progress.confirmed.Spec}
		}
		things = append(things, thing)
	}
	return things
}

const landingThingsQuery = `
	SELECT 'selection', id, json_build_object('location', location, 'item', item, 'spec', spec, 'trade', trade, 'status', status, 'confirmedAt', confirmed_at, 'rejectedAt', rejected_at) FROM material_selections WHERE case_id = ?
	UNION ALL SELECT 'cabinet', id, json_build_object('space', space, 'name', name, 'kind', kind, 'form', form, 'widthCm', width_cm, 'depthCm', depth_cm, 'heightCm', height_cm, 'toCeiling', to_ceiling,
		'door', door, 'board', board, 'hardware', hardware, 'interior', interior) FROM case_cabinets WHERE case_id = ?
	UNION ALL SELECT 'outlet', id, json_build_object('space', space, 'kind', kind, 'quantity', quantity, 'heightCm', height_cm, 'purpose', purpose) FROM case_outlets WHERE case_id = ?
	UNION ALL SELECT 'light', id, json_build_object('space', space, 'kind', kind, 'quantity', quantity, 'lengthCm', length_cm, 'watts', watts, 'kelvin', kelvin, 'purpose', purpose, 'model', model) FROM case_lights WHERE case_id = ?
	UNION ALL SELECT 'door', id, json_build_object('space', space, 'kind', kind, 'place', place, 'quantity', quantity, 'widthCm', width_cm, 'heightCm', height_cm, 'opening', opening, 'swing', swing,
		'finish', finish, 'lock', lock, 'stopper', stopper) FROM case_doors WHERE case_id = ?
	UNION ALL SELECT 'aircon', id, json_build_object('space', space, 'kind', kind, 'place', place, 'quantity', quantity, 'coolingW', cooling_w, 'outdoor', outdoor, 'drain', drain, 'power', power) FROM case_aircons WHERE case_id = ?
	UNION ALL SELECT 'item', id, json_build_object('name', name, 'quantity', quantity, 'brand', brand_model, 'note', spec_note, 'widthMm', width_mm, 'depthMm', depth_mm, 'heightMm', height_mm)
		FROM client_supplied_items WHERE case_id = ? AND selection_id IS NULL
	UNION ALL SELECT 'drawing', group_id, json_build_object('title', title, 'version', version) FROM case_documents d WHERE case_id = ? AND category = '` + string(DocumentDrawing) + `'
		AND version = (SELECT MAX(version) FROM case_documents newest WHERE newest.group_id = d.group_id)
	UNION ALL SELECT 'wish', 0, CAST(NULLIF(furnishing_plan, '') AS json) FROM cases WHERE id = ? AND furnishing_plan <> ''`

const (
	landedRow LandingKind = "landed"
	intakeRow LandingKind = "intake"

	caseNotesRow LandingKind = "case_notes"
)

const landedNeedsQuery = `SELECT '` + string(landedRow) + `', l.id, json_build_object('id', l.id, 'needId', l.need_id, 'caseId', l.case_id, 'kind', l.kind, 'targetId', l.target_id, 'space', l.space, 'name', l.name,
		'facts', '[]'::json, 'seen', CAST(l.seen AS json), 'gone', NOT ` + landingStands + `) FROM need_landings l JOIN client_needs n ON n.id = l.need_id WHERE n.status = '` + string(NeedPlanned) + `' AND `

const newestIntakeQuery = `SELECT '` + string(intakeRow) + `', 0, newest.answers FROM (SELECT json_build_object('spaces', spaces, 'lifestyle', CAST(lifestyle AS text)) AS answers
		FROM client_intakes WHERE case_id = ? AND submitted_at IS NOT NULL ORDER BY id DESC LIMIT 1) newest`

const caseNotesQuery = `SELECT '` + string(caseNotesRow) + `', 0, to_json(notes) FROM cases WHERE id = ?`

func decodedLanding[T any](raw []byte, landing func(T) LandingThing) ([]LandingThing, error) {
	var stored T
	if err := json.Unmarshal(raw, &stored); err != nil {
		return nil, fmt.Errorf("decode what a need can land in: %w", err)
	}
	return []LandingThing{landing(stored)}, nil
}

func withID[T any](id int64, landing func(int64, T) LandingThing) func(T) LandingThing {
	return func(stored T) LandingThing { return landing(id, stored) }
}

type landedNeed struct {
	NeedLanding
	CaseOf int64    `json:"caseId"`
	Seen   []string `json:"seen"`
}

type needSurroundings struct {
	things     []LandingThing
	selections []Selection
	wishes     []FurnishingWish
	landed     []landedNeed
	intake     NeedIntake
	caseNotes  string
}

func (found *needSurroundings) read(row rowScanner) error {
	var kind LandingKind
	var id int64
	var raw []byte
	if err := row.Scan(&kind, &id, &raw); err != nil {
		return err
	}
	var things []LandingThing
	var err error
	switch kind {
	case LandingSelection:
		var stored landingSelection
		err = json.Unmarshal(raw, &stored)
		found.selections = append(found.selections, Selection{ID: id, Location: stored.Location, Item: stored.Item, Spec: stored.Spec, Trade: stored.Trade, Status: stored.Status, ConfirmedAt: stored.ConfirmedAt, RejectedAt: stored.RejectedAt})
	case LandingWish:
		err = json.Unmarshal(raw, &found.wishes)
	case LandingCabinet:
		things, err = decodedLanding(raw, withID(id, cabinetLanding))
	case LandingOutlet:
		things, err = decodedLanding(raw, withID(id, outletLanding))
	case LandingLight:
		things, err = decodedLanding(raw, withID(id, lightLanding))
	case LandingDoor:
		things, err = decodedLanding(raw, withID(id, doorLanding))
	case LandingAircon:
		things, err = decodedLanding(raw, withID(id, airconLanding))
	case LandingItem:
		things, err = decodedLanding(raw, withID(id, itemLanding))
	case LandingDrawing:
		things, err = decodedLanding(raw, func(stored landingDrawing) LandingThing {
			return LandingThing{Kind: LandingDrawing, ID: id, Name: stored.Title, Facts: []string{fmt.Sprintf("第 %d 版", stored.Version)}}
		})
	case landedRow:
		var landed landedNeed
		err = json.Unmarshal(raw, &landed)
		landed.CaseID = landed.CaseOf
		found.landed = append(found.landed, landed)
	case caseNotesRow:
		err = json.Unmarshal(raw, &found.caseNotes)
	case intakeRow:
		var answers struct {
			Spaces    string `json:"spaces"`
			Lifestyle string `json:"lifestyle"`
		}
		if err = json.Unmarshal(raw, &answers); err == nil {
			found.intake.Spaces = answers.Spaces
			found.intake.Lifestyle, err = decodeIntakeLifestyle([]byte(answers.Lifestyle))
		}
	}
	found.things = append(found.things, things...)
	return err
}

func (found needSurroundings) landingThings() []LandingThing {
	things := append(selectionLandings(found.selections), found.things...)
	for _, wish := range found.wishes {
		wished := LandingThing{Kind: LandingWish, Space: wish.Space, Name: wish.Name, Facts: []string{}, Furnishing: true}
		if !slices.ContainsFunc(things, wished.sameFurnishing) {
			things = append(things, wished)
		}
	}
	return things
}

func readNeedSurroundings(ctx context.Context, q queryer, caseID int64, queries ...string) (needSurroundings, error) {
	found := needSurroundings{intake: NeedIntake{Lifestyle: IntakeLifestyle{}.withoutNilLists()}}
	query := strings.Join(queries, " UNION ALL ") + " ORDER BY 2"
	args := slices.Repeat([]any{caseID}, strings.Count(query, "?"))
	return found, eachRow(ctx, q, "what a need can land in", query, args, found.read)
}

func landingThings(ctx context.Context, q queryer, caseID int64) ([]LandingThing, error) {
	found, err := readNeedSurroundings(ctx, q, caseID, landingThingsQuery)
	return found.landingThings(), err
}

func (thing LandingThing) sameFurnishing(other LandingThing) bool {
	switch other.Kind {
	case LandingSelection, LandingWish:
		return other.Space == thing.Space && other.Name == thing.Name
	case LandingItem:
		return other.Name == thing.Name || other.Name == strings.TrimSpace(thing.Space+" "+thing.Name)
	}
	return false
}

func (thing LandingThing) sameRecord(kind LandingKind, id int64, space, name string) bool {
	switch kind {
	case LandingWish:
		return LandingThing{Space: space, Name: name}.sameFurnishing(thing)
	case LandingSelection:
		return thing.Kind == kind && (thing.Space == space && thing.Name == name || thing.ID == id)
	}
	return thing.Kind == kind && thing.ID == id
}

func (thing LandingThing) seen() []string {
	return append(written(thing.Space, thing.Name), thing.Facts...)
}

func thingFor(things []LandingThing, kind LandingKind, id int64, space, name string) *LandingThing {
	i := slices.IndexFunc(things, func(thing LandingThing) bool { return thing.sameRecord(kind, id, space, name) })
	if i < 0 {
		return nil
	}
	return &things[i]
}

func (landing *NeedLanding) comparedWith(things []LandingThing, seen []string) {
	thing := thingFor(things, landing.Kind, landing.TargetID, landing.Space, landing.Name)
	if landing.Gone || thing == nil {
		return
	}
	now := thing.seen()
	landing.Space, landing.Name, landing.Facts, landing.Furnishing = thing.Space, thing.Name, thing.Facts, thing.Furnishing
	was, added := missingFrom(now, seen), missingFrom(seen, now)
	if len(was) > 0 || slices.Contains(added, selectionNotWanted) {
		landing.Was, landing.Now = was, added
	}
}

func (s *Store) listNeedLandings(ctx context.Context, scope caseScope) (byCase[NeedLanding], error) {
	where, args := scope.filter("l.case_id")
	var found needSurroundings
	err := eachRow(ctx, s.db, "where needs landed", landedNeedsQuery+where+` ORDER BY l.id`, args, found.read)
	landings := byCase[NeedLanding]{}
	for _, landed := range found.landed {
		landings.add(landed.CaseID, landed.NeedLanding)
	}
	return landings, err
}

func (list *NeedList) landIn(found needSurroundings) {
	list.Things = found.landingThings()
	for _, landed := range found.landed {
		landing := landed.NeedLanding
		landing.comparedWith(list.Things, landed.Seen)
		if i := slices.IndexFunc(list.Needs, func(need Need) bool { return need.ID == landing.NeedID }); i >= 0 {
			list.Needs[i].Landings = append(list.Needs[i].Landings, landing)
		}
	}
}

func (s *Store) LinkNeed(ctx context.Context, needID int64, input NeedLandingInput) (NeedList, error) {
	return s.changeNeed(ctx, needID, func(tx *Tx, state *clientListState[Need, NeedLine]) error {
		need := state.items[state.index(needID)]
		if need.Priority == NeedFact || need.Status == NeedSkipped {
			return fmt.Errorf("%w: this need has nothing to land in", ErrWrongState)
		}
		things, err := landingThings(ctx, tx, need.CaseID)
		if err != nil {
			return err
		}
		thing := thingFor(things, input.Kind, input.ID, strings.TrimSpace(input.Space), strings.TrimSpace(input.Name))
		if thing == nil {
			return ErrNotFound
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM need_landings l USING client_needs n WHERE l.need_id = ? AND n.id = l.need_id AND n.status <> ?`, needID, NeedPlanned); err != nil {
			return fmt.Errorf("forget where the need landed before: %w", err)
		}
		var linked int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM need_landings WHERE need_id = ?`, needID).Scan(&linked); err != nil {
			return fmt.Errorf("count where the need landed: %w", err)
		}
		if linked >= maxNeedLandings {
			return fmt.Errorf("%w: too many list items", ErrInvalid)
		}
		seen, err := json.Marshal(thing.seen())
		if err != nil {
			return fmt.Errorf("encode where the need landed: %w", err)
		}
		tx.later(`INSERT INTO need_landings (need_id, case_id, kind, target_id, space, name, seen, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT (need_id, kind, target_id, space, name) DO UPDATE SET seen = excluded.seen`, needID, need.CaseID, thing.Kind, thing.ID, thing.Space, thing.Name, string(seen), s.timestamp())
		return saveNeedStatuses(ctx, tx, state, map[int64]NeedStatusInput{needID: {Status: NeedPlanned}})
	})
}

func (s *Store) changeLanding(ctx context.Context, id int64, change func(tx *Tx, state *clientListState[Need, NeedLine], needID int64) error) (NeedList, error) {
	var needID int64
	if err := s.db.QueryRowContext(ctx, `SELECT need_id FROM need_landings WHERE id = ?`, id).Scan(&needID); err != nil {
		return NeedList{}, notFoundIfNoRows(err)
	}
	return s.changeNeed(ctx, needID, func(tx *Tx, state *clientListState[Need, NeedLine]) error { return change(tx, state, needID) })
}

func (s *Store) UnlinkNeed(ctx context.Context, id int64) (NeedList, error) {
	return s.changeLanding(ctx, id, func(tx *Tx, _ *clientListState[Need, NeedLine], needID int64) error {
		tx.later(`DELETE FROM need_landings WHERE id = ?`, id)
		tx.later(`UPDATE client_needs SET status = ? WHERE id = ? AND status = ? AND NOT `+landingsOfNeed, NeedOpen, needID, NeedPlanned)
		return nil
	})
}

func (s *Store) MarkLandingChecked(ctx context.Context, id int64) (NeedList, error) {
	return s.changeLanding(ctx, id, func(tx *Tx, state *clientListState[Need, NeedLine], needID int64) error {
		var landing NeedLanding
		if err := tx.QueryRowContext(ctx, `SELECT case_id, kind, target_id, space, name FROM need_landings WHERE id = ?`, id).Scan(&landing.CaseID, &landing.Kind, &landing.TargetID, &landing.Space, &landing.Name); err != nil {
			return notFoundIfNoRows(err)
		}
		things, err := landingThings(ctx, tx, landing.CaseID)
		if err != nil {
			return err
		}
		thing := thingFor(things, landing.Kind, landing.TargetID, landing.Space, landing.Name)
		if thing == nil {
			return fmt.Errorf("%w: what the need landed in was deleted", ErrWrongState)
		}
		seen, err := json.Marshal(thing.seen())
		if err != nil {
			return fmt.Errorf("encode where the need landed: %w", err)
		}
		tx.later(`DELETE FROM need_landings WHERE need_id = ? AND id <> ? AND kind = ? AND target_id = ? AND space = ? AND name = ?`, needID, id, thing.Kind, thing.ID, thing.Space, thing.Name)
		tx.later(`UPDATE need_landings SET kind = ?, target_id = ?, space = ?, name = ?, seen = ? WHERE id = ?`, thing.Kind, thing.ID, thing.Space, thing.Name, string(seen), id)
		return nil
	})
}
