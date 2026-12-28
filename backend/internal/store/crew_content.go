package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewContentSection string

const (
	CrewSectionStandards CrewContentSection = "standards"
	CrewSectionNote      CrewContentSection = "note"
	CrewSectionOutlets   CrewContentSection = "outlets"
	CrewSectionCabinets  CrewContentSection = "cabinets"
	CrewSectionLights    CrewContentSection = "lights"
	CrewSectionDoors     CrewContentSection = "doors"
	CrewSectionAircons   CrewContentSection = "aircons"
	CrewSectionPins      CrewContentSection = "pins"
	CrewSectionDrawings  CrewContentSection = "drawings"
)

type CrewContent struct {
	Note      string           `json:"note"`
	Standards []string         `json:"standards"`
	Outlets   []CrewOutletLine `json:"outlets"`

	Cabinets []CrewCabinetLine `json:"cabinets"`
	Lights   []CrewLightLine   `json:"lights"`
	Doors    []CrewDoorLine    `json:"doors"`
	Aircons  []CrewAirconLine  `json:"aircons"`
	Pins     []CrewPinMark     `json:"pins"`

	pinnables []crewPinnable
}

type BeforeAfter[T any] struct {
	Before T `json:"before"`
	After  T `json:"after"`
}

type CrewContentChange struct {
	Standards *BeforeAfter[[]string]         `json:"standards,omitempty"`
	Note      *BeforeAfter[string]           `json:"note,omitempty"`
	Outlets   *BeforeAfter[[]CrewOutletLine] `json:"outlets,omitempty"`

	Cabinets *BeforeAfter[[]CrewCabinetLine] `json:"cabinets,omitempty"`
	Lights   *BeforeAfter[[]CrewLightLine]   `json:"lights,omitempty"`
	Doors    *BeforeAfter[[]CrewDoorLine]    `json:"doors,omitempty"`
	Aircons  *BeforeAfter[[]CrewAirconLine]  `json:"aircons,omitempty"`
	Pins     []CrewPinChange                 `json:"pins,omitempty"`
}

type CrewContentUpdate struct {
	CrewContentChange
	Seen      string `json:"seen"`
	AfterDone bool   `json:"afterDone,omitempty"`
}

type ListWaitingFor string

const (
	ListNotSent       ListWaitingFor = "send"
	ListNotConfirmed  ListWaitingFor = "confirm"
	ListAskedToRevise ListWaitingFor = "revise"
)

type CrewDoneChange struct {
	CrewContentChange
	OutletsWaiting  ListWaitingFor `json:"outletsWaiting,omitempty"`
	CabinetsWaiting ListWaitingFor `json:"cabinetsWaiting,omitempty"`
	LightsWaiting   ListWaitingFor `json:"lightsWaiting,omitempty"`
	DoorsWaiting    ListWaitingFor `json:"doorsWaiting,omitempty"`
	AirconsWaiting  ListWaitingFor `json:"airconsWaiting,omitempty"`
}

type UnseenCrewChange struct {
	AssignmentID int64                `json:"assignmentId"`
	Trade        string               `json:"trade"`
	CrewName     string               `json:"crewName,omitempty"`
	StartsOn     string               `json:"startsOn"`
	Sections     []CrewContentSection `json:"sections"`
}

type crewContentScan struct {
	Known       *CrewContent `json:"known"`
	Shown       *CrewContent `json:"shown"`
	Now         CrewContent  `json:"now"`
	SeenAt      *time.Time   `json:"seenAt"`
	Fingerprint string       `json:"fingerprint"`
	Done        *CrewContent `json:"done"`
	Planned     CrewContent  `json:"planned"`

	Pinnables []crewPinnable `json:"pinnables"`

	OutletsWaiting  ListWaitingFor `json:"outletsWaiting"`
	CabinetsWaiting ListWaitingFor `json:"cabinetsWaiting"`
	LightsWaiting   ListWaitingFor `json:"lightsWaiting"`
	DoorsWaiting    ListWaitingFor `json:"doorsWaiting"`
	AirconsWaiting  ListWaitingFor `json:"airconsWaiting"`
}

type crewWithUnseenContent struct {
	UnseenCrewChange
	EntersOn crewEntryDay `json:"entersOn"`
	EndsOn   string       `json:"endsOn"`
	Rework   bool         `json:"rework"`
	Shown    CrewContent  `json:"shown"`
	Now      CrewContent  `json:"now"`

	Pinnables []crewPinnable `json:"pinnables"`
}

var (
	electricalCrew = `a.trade LIKE '%` + electricalTrade + `%'`
	cabinetCrew    = `a.trade ~ '木|系統|廚'`
	lightingCrew   = `a.trade ~ '` + electricalTrade + `|` + lightingTradeWord + `'`

	doorCrew = `a.trade ~ '木|` + doorTradeWord + `'`

	airconCrew = `a.trade ~ '` + electricalTrade + `|` + airconTradeWords + `'`

	draftOutlets = `COALESCE((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'space', o.space, 'kind', o.kind, 'quantity', o.quantity,
			'heightCm', o.height_cm, 'purpose', o.purpose, 'note', o.note) ORDER BY o.id) FROM case_outlets o WHERE o.case_id = a.case_id), '[]')`

	sentOutlets = `COALESCE((SELECT COALESCE((SELECT jsonb_agg(jsonb_build_object('id', line->'id', 'space', line->'space', 'kind', line->'kind', 'quantity', line->'quantity',
			'heightCm', line->'heightCm', 'purpose', line->'purpose', 'note', line->'note') ORDER BY (line->>'id')::bigint) FROM jsonb_array_elements(ol.sent_lines::jsonb) line), '[]')
		FROM case_outlet_lists ol WHERE ol.case_id = a.case_id AND ol.sent_lines <> ''), ` + draftOutlets + `)`

	crewContentStart    = `(SELECT (jsonb_build_object('note', a.note, 'standards', a.work_standards::jsonb, 'outlets', CASE WHEN ` + electricalCrew + ` THEN `
	crewContentCabinets = ` ELSE '[]' END) || CASE WHEN ` + cabinetCrew + ` THEN COALESCE((SELECT jsonb_build_object('cabinets', `
	crewContentCabined  = `) FROM case_cabinet_confirmations kc JOIN case_cabinet_lists kl ON kl.case_id = kc.case_id WHERE kc.case_id = a.case_id ORDER BY kc.version DESC LIMIT 1), '{}') ELSE '{}' END`
	crewContentEnd      = `)::text)`

	confirmedCabinets = `CASE WHEN kl.sent_lines = '[]' THEN '[]' ELSE (SELECT jsonb_agg(line - 'clientNote' - 'addedByClient' ORDER BY (line->>'id')::bigint) FROM jsonb_array_elements(kc.lines::jsonb) line) END`

	draftCabinets = `COALESCE((SELECT jsonb_agg(jsonb_build_object('id', k.id, 'space', k.space, 'name', k.name, 'kind', k.kind, 'form', k.form, 'widthCm', k.width_cm, 'depthCm', k.depth_cm, 'heightCm', k.height_cm,
			'toCeiling', k.to_ceiling, 'door', k.door, 'board', k.board, 'hardware', k.hardware, 'interior', k.interior, 'note', k.note) ORDER BY k.id) FROM case_cabinets k WHERE k.case_id = a.case_id), '[]')`

	confirmedLights = `CASE WHEN ll.sent_lines = '[]' THEN '[]' ELSE (SELECT jsonb_agg(line - 'clientNote' - 'addedByClient' ORDER BY (line->>'id')::bigint) FROM jsonb_array_elements(lc.lines::jsonb) line) END`

	draftLights = `COALESCE((SELECT jsonb_agg(jsonb_build_object('id', g.id, 'space', g.space, 'kind', g.kind, 'quantity', g.quantity, 'lengthCm', g.length_cm, 'watts', g.watts, 'kelvin', g.kelvin,
			'purpose', g.purpose, 'model', g.model, 'hole', g.hole, 'note', g.note) ORDER BY g.id) FROM case_lights g WHERE g.case_id = a.case_id), '[]')`

	confirmedDoors = `CASE WHEN rl.sent_lines = '[]' THEN '[]' ELSE (SELECT jsonb_agg(line - 'clientNote' - 'addedByClient' ORDER BY (line->>'id')::bigint) FROM jsonb_array_elements(rc.lines::jsonb) line) END`

	draftDoors = `COALESCE((SELECT jsonb_agg(jsonb_build_object(` + doorJSON + `) ORDER BY r.id) FROM case_doors r WHERE r.case_id = a.case_id), '[]')`

	confirmedAircons = `CASE WHEN rl.sent_lines = '[]' THEN '[]' ELSE (SELECT jsonb_agg(line - 'clientNote' - 'addedByClient' ORDER BY (line->>'id')::bigint) FROM jsonb_array_elements(rc.lines::jsonb) line) END`

	draftAircons = `COALESCE((SELECT jsonb_agg(jsonb_build_object(` + airconJSON + `) ORDER BY r.id) FROM case_aircons r WHERE r.case_id = a.case_id), '[]')`

	crewContentUntilPins = crewContentStart + sentOutlets + crewContentCabinets + confirmedCabinets + crewContentCabined + crewContentLights(confirmedLights) + crewContentDoors(confirmedDoors) + crewContentAircons(confirmedAircons) + ` || jsonb_build_object('pins', `

	crewContentNow         = crewContentUntilPins + crewPinMarks + `)` + crewContentEnd
	crewContentOnce        = `(SELECT ` + crewContentNow + ` AS now OFFSET 0)`
	crewContentOncePerCase = strings.ReplaceAll(crewContentOnce, `a.case_id`, `cases.id`)
	crewContentPlanned     = crewContentStart + draftOutlets + crewContentCabinets + draftCabinets + crewContentCabined + crewContentLights(draftLights) + crewContentDoors(draftDoors) + crewContentAircons(draftAircons) + crewContentEnd

	crewWorkOpen = `(a.done_at IS NULL OR (a.rework_requested_at IS NOT NULL AND a.rework_done_at IS NULL AND a.done_confirmed_at IS NULL))`

	crewContentNotShown = `NOT EXISTS (SELECT 1 FROM crew_content_views v WHERE v.crew_assignment_id = a.id AND v.shown = ` + crewContentNow + `)`

	recordCrewContentShown = `INSERT INTO crew_content_views AS v (crew_assignment_id, case_id, known, shown)
		SELECT a.id, a.case_id, content.now, content.now
		FROM opened JOIN crew_assignments a ON a.id = opened.target_id CROSS JOIN LATERAL ` + crewContentOnce + ` content
		WHERE opened.kind = '` + string(ShareCrew) + `'
		ON CONFLICT (crew_assignment_id) DO UPDATE SET known = CASE WHEN v.known = '' THEN excluded.known ELSE v.known END, shown = excluded.shown,
			changes_seen_at = CASE WHEN v.shown <> '' THEN v.changes_seen_at END
		WHERE v.shown <> excluded.shown
		RETURNING crew_assignment_id`
)

var (
	crewContentColumn = `(SELECT json_build_object('known', NULLIF(v.known, '')::json, 'shown', NULLIF(v.shown, '')::json, 'now', content.now::json, 'seenAt', v.changes_seen_at, 'fingerprint', ` + fingerprintOf(`content.now`) + `, 'pinnables', ` + crewPinnablesOf("a.case_id") + `)::jsonb
			|| CASE WHEN ` + crewWorkOpen + ` THEN '{}' ELSE jsonb_build_object('done', v.done::jsonb, 'planned', ` + crewContentPlanned + `::jsonb, 'outletsWaiting',
				` + listWaitingOf("case_outlet_lists", ShareOutlets) + `, 'cabinetsWaiting', ` + listWaitingOf("case_cabinet_lists", ShareCabinets) + `, 'lightsWaiting', ` + listWaitingOf("case_light_lists", ShareLights) + `, 'doorsWaiting', ` + listWaitingOf("case_door_lists", ShareDoors) + `, 'airconsWaiting', ` + listWaitingOf("case_aircon_lists", ShareAircons) + `) END
		FROM crew_content_views v CROSS JOIN LATERAL ` + crewContentOnce + ` content
		WHERE v.crew_assignment_id = a.id AND CASE WHEN ` + crewWorkOpen + ` THEN v.shown ELSE v.done END <> '' AND c.archived_at IS NULL AND c.accepted_at IS NULL)`

	unseenCrewContentColumn = `
	CASE WHEN archived_at IS NULL AND accepted_at IS NULL THEN (
		SELECT json_agg(json_build_object('assignmentId', a.id, 'trade', a.trade, 'crewName', a.crew_name, 'entersOn', ` + crewEntryDayIn("cases", "a") + `, 'endsOn', a.ends_on, 'rework', a.done_at IS NOT NULL,
			'shown', v.shown::json, 'now', content.now::json, 'pinnables', ` + crewPinnablesOf("cases.id") + `) ORDER BY a.starts_on, a.id)
		FROM crew_content_views v JOIN ` + siteVisits + ` a ON a.id = v.crew_assignment_id CROSS JOIN LATERAL ` + crewContentOncePerCase + ` content
		WHERE v.case_id = cases.id AND a.case_id = cases.id AND v.shown <> '' AND v.shown <> content.now AND ` + crewWorkOpen + `
			AND a.starts_on <= ? AND (a.done_at IS NOT NULL OR a.ends_on >= ?))
	END`
)

func unseenCrewContentArgs(today string) []any {
	return []any{lastDayToRemindCrew(today), firstDayToRemindCrew(today)}
}

func lastDayToRemindCrew(today string) string {
	return shiftDate(today, CrewReadinessWithinDays)
}

func firstDayToRemindCrew(today string) string {
	return shiftDate(today, -overdueCrewReportDays)
}

func crewContentLights(lines string) string {
	return ` || CASE WHEN ` + lightingCrew + ` THEN COALESCE((SELECT jsonb_build_object('lights', ` + lines + `) FROM case_light_confirmations lc JOIN case_light_lists ll ON ll.case_id = lc.case_id
		WHERE lc.case_id = a.case_id ORDER BY lc.version DESC LIMIT 1), '{}') ELSE '{}' END`
}

func crewContentDoors(lines string) string {
	return ` || CASE WHEN ` + doorCrew + ` THEN COALESCE((SELECT jsonb_build_object('doors', ` + lines + `) FROM case_door_confirmations rc JOIN case_door_lists rl ON rl.case_id = rc.case_id
		WHERE rc.case_id = a.case_id ORDER BY rc.version DESC LIMIT 1), '{}') ELSE '{}' END`
}

func crewContentAircons(lines string) string {
	return ` || CASE WHEN ` + airconCrew + ` THEN COALESCE((SELECT jsonb_build_object('aircons', ` + lines + `) FROM case_aircon_confirmations rc JOIN case_aircon_lists rl ON rl.case_id = rc.case_id
		WHERE rc.case_id = a.case_id ORDER BY rc.version DESC LIMIT 1), '{}') ELSE '{}' END`
}

func listWaitingOf(states string, kind ShareKind) string {
	return `(SELECT CASE WHEN st.unsent THEN '` + string(ListNotSent) + `' WHEN ` + unansweredAsk(kind, "st.case_id") + ` THEN '` + string(ListAskedToRevise) + `' WHEN st.awaiting THEN '` + string(ListNotConfirmed) + `' END FROM ` + states + ` st WHERE st.case_id = a.case_id)`
}

func cabinetsBetween(before, after []CrewCabinetLine, trade string) *BeforeAfter[[]CrewCabinetLine] {
	concerns := cabinetsConcerning(trade, slices.Concat(before, after))
	return changeBetween(append([]CrewCabinetLine{}, cabinetsWhere(before, concerns)...), append([]CrewCabinetLine{}, cabinetsWhere(after, concerns)...))
}

func changeBetween[T any](before, after T) *BeforeAfter[T] {
	if reflect.DeepEqual(before, after) {
		return nil
	}
	return &BeforeAfter[T]{Before: before, After: after}
}

func (before *CrewContent) changeTo(after CrewContent, trade string) *CrewContentChange {
	change := CrewContentChange{Note: changeBetween(before.Note, after.Note)}
	if !sameLines(before.Standards, after.Standards) {
		change.Standards = &BeforeAfter[[]string]{Before: before.Standards, After: after.Standards}
	}
	if domain.SameTrade(trade, electricalTrade) {
		change.Outlets = changeBetween(before.Outlets, after.Outlets)
	}
	if installsLights(trade) {
		change.Lights = changeBetween(append([]CrewLightLine{}, before.Lights...), append([]CrewLightLine{}, after.Lights...))
	}
	if hangsDoors(trade) {
		change.Doors = changeBetween(append([]CrewDoorLine{}, before.Doors...), append([]CrewDoorLine{}, after.Doors...))
	}
	if installsAircons(trade) {
		change.Aircons = changeBetween(append([]CrewAirconLine{}, before.Aircons...), append([]CrewAirconLine{}, after.Aircons...))
	}
	if buildsCabinets(trade) {
		change.Cabinets = cabinetsBetween(before.Cabinets, after.Cabinets, trade)
	}
	change.Pins = before.pinChangesTo(after, trade)
	if len(change.sections()) == 0 {
		return nil
	}
	return &change
}

func sameLines(a, b []string) bool {
	return slices.Equal(slices.Sorted(slices.Values(a)), slices.Sorted(slices.Values(b)))
}

func (change CrewContentChange) sections() []CrewContentSection {
	sections := []CrewContentSection{}
	if change.Standards != nil {
		sections = append(sections, CrewSectionStandards)
	}
	if change.Note != nil {
		sections = append(sections, CrewSectionNote)
	}
	if change.Outlets != nil {
		sections = append(sections, CrewSectionOutlets)
	}
	if change.Lights != nil {
		sections = append(sections, CrewSectionLights)
	}
	if change.Doors != nil {
		sections = append(sections, CrewSectionDoors)
	}
	if change.Aircons != nil {
		sections = append(sections, CrewSectionAircons)
	}
	if change.Cabinets != nil {
		sections = append(sections, CrewSectionCabinets)
	}
	if len(change.Pins) > 0 {
		sections = append(sections, CrewSectionPins)
	}
	return sections
}

func (a *CrewAssignment) setContentChanges(raw sql.NullString) error {
	if !raw.Valid {
		return nil
	}
	var scan crewContentScan
	if err := json.Unmarshal([]byte(raw.String), &scan); err != nil {
		return fmt.Errorf("decode crew content: %w", err)
	}
	if scan.Done != nil {
		a.setChangesAfterDone(scan)
		return nil
	}
	scan.Now.pinnables = scan.Pinnables
	a.ContentChange = scan.Shown.changeTo(scan.Now, a.Trade)
	a.ContentSeenAt = scan.SeenAt
	if change := scan.Known.changeTo(scan.Now, a.Trade); change != nil {
		a.crewUpdate = &CrewContentUpdate{CrewContentChange: *change, Seen: scan.Fingerprint}
	}
	return nil
}

func (a *CrewAssignment) setChangesAfterDone(scan crewContentScan) {
	scan.Now.Pins = nil
	if scan.Done.Cabinets == nil {
		scan.Planned.Cabinets, scan.Now.Cabinets = nil, nil
	}
	if scan.Done.Lights == nil {
		scan.Planned.Lights, scan.Now.Lights = nil, nil
	}
	if scan.Done.Doors == nil {
		scan.Planned.Doors, scan.Now.Doors = nil, nil
	}
	if scan.Done.Aircons == nil {
		scan.Planned.Aircons, scan.Now.Aircons = nil, nil
	}
	if change := scan.Done.changeTo(scan.Planned, a.Trade); change != nil {
		a.DoneChange = &CrewDoneChange{CrewContentChange: *change}
		if change.Outlets != nil {
			a.DoneChange.OutletsWaiting = scan.OutletsWaiting
		}
		if change.Cabinets != nil {
			a.DoneChange.CabinetsWaiting = scan.CabinetsWaiting
		}
		if change.Lights != nil {
			a.DoneChange.LightsWaiting = scan.LightsWaiting
		}
		if change.Doors != nil {
			a.DoneChange.DoorsWaiting = scan.DoorsWaiting
		}
		if change.Aircons != nil {
			a.DoneChange.AirconsWaiting = scan.AirconsWaiting
		}
	}
	if scan.OutletsWaiting == ListNotSent {
		scan.Now.Outlets = scan.Done.Outlets
	}
	if scan.CabinetsWaiting != "" {
		scan.Now.Cabinets = scan.Done.Cabinets
	}
	if scan.LightsWaiting != "" {
		scan.Now.Lights = scan.Done.Lights
	}
	if scan.DoorsWaiting != "" {
		scan.Now.Doors = scan.Done.Doors
	}
	if scan.AirconsWaiting != "" {
		scan.Now.Aircons = scan.Done.Aircons
	}
	change := scan.Done.changeTo(scan.Now, a.Trade)
	if change == nil {
		return
	}
	a.crewUpdate = &CrewContentUpdate{CrewContentChange: *change, AfterDone: true}
	if scan.Known == nil || scan.Known.changeTo(scan.Now, a.Trade) != nil {
		a.crewUpdate.Seen = scan.Fingerprint
	}
}

type doneContent string

const (
	doneAsShownToCrew doneContent = `CASE WHEN v.shown = '' THEN excluded.done ELSE v.shown END, known = v.shown`
	doneAsPlanned     doneContent = `excluded.done`
)

func rememberDoneContent(ctx context.Context, tx *Tx, assignmentID int64, content doneContent) error {
	current := crewContentNow
	if content == doneAsPlanned {
		current = crewContentPlanned
	}
	tx.later(`INSERT INTO crew_content_views AS v (crew_assignment_id, case_id, known, shown, done)
		 SELECT a.id, a.case_id, '', '', `+current+` FROM crew_assignments a WHERE a.id = ?
		 ON CONFLICT (crew_assignment_id) DO UPDATE SET done = `+string(content), assignmentID)
	return nil
}

func (a *CrewAssignment) CrewUpdate() *CrewContentUpdate {
	return a.crewUpdate
}

func (s *Store) MarkCrewContentSeen(ctx context.Context, assignmentID int64, seen string) error {
	result, err := s.db.ExecContext(ctx,
		`UPDATE crew_content_views v SET known = content.now, shown = content.now, changes_seen_at = CASE WHEN v.shown = content.now THEN v.changes_seen_at ELSE ? END
		 FROM crew_assignments a CROSS JOIN LATERAL `+crewContentOnce+` content
		 WHERE a.id = ? AND v.crew_assignment_id = a.id AND `+fingerprintOf(`content.now`)+` = ?`, s.timestamp(), assignmentID, strings.TrimSpace(seen))
	if err != nil {
		return fmt.Errorf("mark crew content seen: %w", err)
	}
	if updated, err := result.RowsAffected(); err != nil || updated == 0 {
		return fmt.Errorf("%w: crew content changed since the page was opened", ErrContentChanged)
	}
	return nil
}

func (s *Store) noteCrewSawChanges(ctx context.Context, assignmentID int64, shownBefore, stamp string) error {
	var trade string
	var scan crewContentScan
	var raw string
	err := s.db.QueryRowContext(ctx,
		`SELECT a.trade, json_build_object('now', v.shown::json, 'pinnables', `+crewPinnablesOf("a.case_id")+`)::text FROM crew_content_views v JOIN crew_assignments a ON a.id = v.crew_assignment_id WHERE a.id = ?`, assignmentID).Scan(&trade, &raw)
	if err != nil {
		return fmt.Errorf("read content shown to crew: %w", err)
	}
	if err := json.Unmarshal([]byte(raw), &scan); err != nil {
		return fmt.Errorf("decode content shown to crew: %w", err)
	}
	var before CrewContent
	if err := json.Unmarshal([]byte(shownBefore), &before); err != nil {
		return fmt.Errorf("decode content shown before: %w", err)
	}
	scan.Now.pinnables = scan.Pinnables
	if before.changeTo(scan.Now, trade) == nil {
		return nil
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE crew_content_views SET changes_seen_at = ? WHERE crew_assignment_id = ?`, stamp, assignmentID); err != nil {
		return fmt.Errorf("record that the crew saw the changes: %w", err)
	}
	return nil
}

var (
	fillOpenedCrewContent = `INSERT INTO crew_content_views (crew_assignment_id, case_id, known, shown)
		 SELECT a.id, a.case_id, content.now, content.now FROM crew_assignments a CROSS JOIN LATERAL ` + crewContentOnce + ` content
		 WHERE EXISTS (SELECT 1 FROM share_links l WHERE l.kind = ? AND l.target_id = a.id AND l.first_opened_at IS NOT NULL AND l.revoked_at IS NULL)
		   AND NOT EXISTS (SELECT 1 FROM crew_content_views v WHERE v.crew_assignment_id = a.id)
		 ON CONFLICT (crew_assignment_id) DO NOTHING`
	fillCrewContentAtCompletion = `INSERT INTO crew_content_views AS v (crew_assignment_id, case_id, known, shown, done)
		 SELECT a.id, a.case_id, '', '', ` + crewContentPlanned + ` FROM crew_assignments a
		 WHERE a.done_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM crew_content_views filled WHERE filled.crew_assignment_id = a.id AND filled.done <> '')
		 ON CONFLICT (crew_assignment_id) DO UPDATE SET done = excluded.done`
)

func fillCrewContentViews(ctx context.Context, tx *Tx) error {
	if _, err := tx.ExecContext(ctx, fillOpenedCrewContent, ShareCrew); err != nil {
		return fmt.Errorf("fill crew content views: %w", err)
	}
	if _, err := tx.ExecContext(ctx, fillCrewPinBaselines); err != nil {
		return fmt.Errorf("fill pins crews have seen: %w", err)
	}
	if _, err := tx.ExecContext(ctx, fillCrewContentAtCompletion); err != nil {
		return fmt.Errorf("fill content at completion: %w", err)
	}
	return nil
}

func unseenCrewChanges(raw sql.NullString, today string) ([]UnseenCrewChange, error) {
	if !raw.Valid || raw.String == "" {
		return nil, nil
	}
	var crews []crewWithUnseenContent
	if err := json.Unmarshal([]byte(raw.String), &crews); err != nil {
		return nil, fmt.Errorf("decode unseen crew changes: %w", err)
	}
	unseen := []UnseenCrewChange{}
	for _, crew := range crews {
		crew.StartsOn = string(crew.EntersOn)
		crew.Now.pinnables = crew.Pinnables
		change := crew.Shown.changeTo(crew.Now, crew.Trade)
		if change == nil || !crewNeedsReminder(crew.StartsOn, crew.EndsOn, crew.Rework, today) {
			continue
		}
		crew.Sections = change.sections()
		unseen = append(unseen, crew.UnseenCrewChange)
	}
	return unseen, nil
}

func crewNeedsReminder(startsOn, endsOn string, rework bool, today string) bool {
	return startsOn <= lastDayToRemindCrew(today) && (rework || endsOn >= firstDayToRemindCrew(today))
}
