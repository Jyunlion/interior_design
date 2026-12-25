package store

import (
	"context"
	"fmt"
	"math"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const clearPinMove = 0.015

type CrewPinMark struct {
	ID         int64       `json:"id"`
	Number     int         `json:"number"`
	Kind       PlanPinKind `json:"kind"`
	ItemID     int64       `json:"itemId"`
	X          float64     `json:"x"`
	Y          float64     `json:"y"`
	Space      string      `json:"space"`
	Title      string      `json:"title"`
	Trade      string      `json:"trade"`
	GroupID    int64       `json:"groupId"`
	DocumentID int64       `json:"documentId"`
	Drawing    string      `json:"drawing"`
	Trades     string      `json:"trades"`
}

type crewPinnable struct {
	Kind   PlanPinKind `json:"kind"`
	ItemID int64       `json:"itemId"`
	Trade  string      `json:"trade"`
}

type CrewPinChangeKind string

const (
	CrewPinAdded    CrewPinChangeKind = "added"
	CrewPinMoved    CrewPinChangeKind = "moved"
	CrewPinRelinked CrewPinChangeKind = "relinked"
	CrewPinRemoved  CrewPinChangeKind = "removed"
)

type CrewPinChange struct {
	Change     CrewPinChangeKind `json:"change"`
	PinID      int64             `json:"pinId"`
	Kind       PlanPinKind       `json:"kind"`
	Number     int               `json:"number,omitempty"`
	Space      string            `json:"space"`
	Title      string            `json:"title"`
	GroupID    int64             `json:"groupId"`
	DocumentID int64             `json:"documentId"`
	Drawing    string            `json:"drawing"`
}

var (
	databaseTimestamp = `to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`
	placingPinsUntil  = `to_char((now() + interval '10 minutes') AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`

	latestDocument = `NOT EXISTS (SELECT 1 FROM case_documents newer WHERE newer.group_id = d.group_id AND newer.version > d.version)`

	settledSelection = `(SELECT chosen.* FROM material_selections chosen
		WHERE chosen.case_id = s.case_id AND chosen.location = s.location AND chosen.item = s.item AND chosen.status = 'confirmed'
			AND NOT EXISTS (SELECT 1 FROM material_selections other WHERE ` + selectionSamePlace + ` AND other.status = 'rejected'
				AND (COALESCE(other.rejected_at, chosen.confirmed_at), other.id) > (chosen.confirmed_at, chosen.id))
			AND NOT EXISTS (SELECT 1 FROM material_selections other WHERE ` + selectionSamePlace + ` AND other.status = 'confirmed' AND (other.confirmed_at, other.id) > (chosen.confirmed_at, chosen.id))
			AND NOT ` + coveredPriceUnsignedOf("chosen") + `
			AND (COALESCE(chosen.price_delta = ` + coveredPriceOf("chosen") + `, TRUE) OR chosen.price_settled_at IS NOT NULL
				OR EXISTS (SELECT 1 FROM change_orders o WHERE o.id = chosen.change_order_id AND o.status = 'approved')))`

	markOfPin = `jsonb_build_object('id', p.id, 'number', p.number, 'kind', p.kind, 'itemId', COALESCE(p.outlet_id, p.cabinet_id, p.selection_id, p.punch_item_id), 'x', p.x, 'y', p.y,
			'space', COALESCE(defect.location, settled.location, ''), 'title', COALESCE(defect.description, settled.item, ''), 'trade', COALESCE(defect.trade, settled.trade, ''))`

	pinsForCrews = ` FROM plan_pins p
		LEFT JOIN punch_items defect ON defect.id = p.punch_item_id AND defect.status = 'open'
		LEFT JOIN material_selections s ON s.id = p.selection_id AND p.kind = 'selection'
		LEFT JOIN LATERAL ` + settledSelection + ` settled ON TRUE
		WHERE (p.kind IN ('outlet', 'cabinet') OR defect.id IS NOT NULL OR settled.id IS NOT NULL)`

	placingPins = `(h.until > ` + databaseTimestamp + ` OR d.pins_unchecked)`

	crewPinMarksStart = `COALESCE((SELECT jsonb_agg(marked.pin || jsonb_build_object('groupId', d.group_id, 'documentId', d.id, 'drawing', d.title, 'trades', d.trades) ORDER BY d.group_id, (marked.pin->>'number')::int)
		FROM case_documents d LEFT JOIN plan_pin_holds h ON h.drawing_group_id = d.group_id AND `

	crewPinMarksEnd = `
		CROSS JOIN LATERAL (
			SELECT held.pin FROM jsonb_array_elements(h.marks::jsonb) AS held(pin) WHERE h.marks IS NOT NULL AND (held.pin->>'kind' <> 'outlet' OR ` + electricalCrew + `) AND (held.pin->>'kind' <> 'cabinet' OR ` + cabinetCrew + `)
			UNION ALL SELECT ` + markOfPin + pinsForCrews + ` AND p.drawing_group_id = d.group_id AND h.marks IS NULL AND (p.kind <> 'outlet' OR ` + electricalCrew + `) AND (p.kind <> 'cabinet' OR ` + cabinetCrew + `)
		) marked
		WHERE d.case_id = a.case_id AND d.category = 'drawing' AND ` + latestDocument + `), '[]')`

	crewPinMarks     = crewPinMarksStart + placingPins + crewPinMarksEnd
	livePinMarks     = crewPinMarksStart + `FALSE` + crewPinMarksEnd
	crewSeesPinsLive = crewContentUntilPins + livePinMarks + `)` + crewContentEnd
)

func crewPinnablesOf(caseID string) string {
	return `(SELECT COALESCE(jsonb_agg(listed.item), '[]') FROM (
			SELECT jsonb_build_object('kind', 'punch', 'itemId', i.id, 'trade', i.trade) AS item FROM punch_items i WHERE i.case_id = ` + caseID + ` AND i.status = 'open'
			UNION ALL SELECT jsonb_build_object('kind', 'selection', 'itemId', s.id, 'trade', settled.trade) FROM material_selections s CROSS JOIN LATERAL ` + settledSelection + ` settled WHERE s.case_id = ` + caseID + `
		) listed)`
}

func (content CrewContent) itemNames(trade string) map[planItemKey]PlanItem {
	names := map[planItemKey]PlanItem{}
	if domain.SameTrade(trade, electricalTrade) {
		for _, outlet := range content.Outlets {
			names[planItemKey{kind: PlanOutlet, id: outlet.ID}] = outletPlanItem(outlet.ID, outlet.OutletSpec)
		}
	}
	if buildsCabinets(trade) {
		for _, cabinet := range cabinetsWhere(content.Cabinets, cabinetsConcerning(trade, content.Cabinets)) {
			names[planItemKey{kind: PlanCabinet, id: cabinet.ID}] = cabinetPlanItem(cabinet.ID, cabinet.CabinetSpec)
		}
	}
	return names
}

func (content CrewContent) pinsSeenBy(trade string) []CrewPinMark {
	names := content.itemNames(trade)
	seen := []CrewPinMark{}
	numbers := map[int64]int{}
	for _, pin := range content.Pins {
		if pin.Trades != "" && !taggedForTrade(splitLines(pin.Trades), trade) {
			continue
		}
		if pin.Kind == PlanOutlet || pin.Kind == PlanCabinet {
			item, listed := names[planItemKey{kind: pin.Kind, id: pin.ItemID}]
			if !listed {
				continue
			}
			pin.Space, pin.Title = item.Space, item.Title
		} else if !crewOwnsItem(pin.Kind, pin.Trade, trade) {
			continue
		}
		numbers[pin.GroupID]++
		pin.Number = numbers[pin.GroupID]
		seen = append(seen, pin)
	}
	return seen
}

func crewOwnsItem(kind PlanPinKind, itemTrade, trade string) bool {
	if kind == PlanPunch {
		return domain.TradeKey(itemTrade) == domain.TradeKey(trade)
	}
	return domain.SameTrade(itemTrade, trade)
}

func (content CrewContent) stillShows(pin CrewPinMark, trade string) bool {
	if pin.Kind == PlanOutlet || pin.Kind == PlanCabinet {
		_, listed := content.itemNames(trade)[planItemKey{kind: pin.Kind, id: pin.ItemID}]
		return listed
	}
	return slices.ContainsFunc(content.pinnables, func(item crewPinnable) bool {
		return item.Kind == pin.Kind && item.ItemID == pin.ItemID && crewOwnsItem(item.Kind, item.Trade, trade)
	})
}

func (pin CrewPinMark) movedClearlyFrom(before CrewPinMark) bool {
	return max(math.Abs(pin.X-before.X), math.Abs(pin.Y-before.Y)) >= clearPinMove
}

func (pin CrewPinMark) marksAnotherItemThan(before CrewPinMark) bool {
	return (pin.Kind != before.Kind || pin.ItemID != before.ItemID || pin.Kind == PlanNote) && (pin.Space != before.Space || pin.Title != before.Title)
}

func (pin CrewPinMark) as(change CrewPinChangeKind) CrewPinChange {
	return CrewPinChange{Change: change, PinID: pin.ID, Kind: pin.Kind, Number: pin.Number, Space: pin.Space, Title: pin.Title, GroupID: pin.GroupID, DocumentID: pin.DocumentID, Drawing: pin.Drawing}
}

func (before *CrewContent) pinChangesTo(after CrewContent, trade string) []CrewPinChange {
	if before.Pins == nil || after.Pins == nil {
		return nil
	}
	return pinChangesBetween(before.pinsSeenBy(trade), after.pinsSeenBy(trade), func(pin CrewPinMark) bool { return after.stillShows(pin, trade) })
}

func pinChangesBetween(pinsBefore, pinsAfter []CrewPinMark, listsRemoved func(CrewPinMark) bool) []CrewPinChange {
	known, now := map[int64]CrewPinMark{}, map[int64]bool{}
	for _, pin := range pinsBefore {
		known[pin.ID] = pin
	}
	changes := []CrewPinChange{}
	for _, pin := range pinsAfter {
		now[pin.ID] = true
		switch old, seen := known[pin.ID]; {
		case !seen:
			changes = append(changes, pin.as(CrewPinAdded))
		case pin.marksAnotherItemThan(old):
			changes = append(changes, pin.as(CrewPinRelinked))
		case pin.movedClearlyFrom(old):
			changes = append(changes, pin.as(CrewPinMoved))
		}
	}
	for _, pin := range pinsBefore {
		if !now[pin.ID] && listsRemoved(pin) {
			pin.Number = 0
			changes = append(changes, pin.as(CrewPinRemoved))
		}
	}
	return changes
}

func holdCrewPins(ctx context.Context, tx *Tx, caseID, groupID int64) error {
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO plan_pin_holds AS h (drawing_group_id, case_id, marks, until)
		 SELECT ?, ?, COALESCE((SELECT jsonb_agg(`+markOfPin+` ORDER BY p.number)`+pinsForCrews+` AND p.drawing_group_id = ?), '[]')::text, `+placingPinsUntil+`
		 ON CONFLICT (drawing_group_id) DO UPDATE SET until = excluded.until,
		   marks = CASE WHEN EXISTS (SELECT 1 FROM case_documents d WHERE d.group_id = h.drawing_group_id AND `+latestDocument+` AND `+placingPins+`) THEN h.marks ELSE excluded.marks END`,
		groupID, caseID, groupID); err != nil {
		return fmt.Errorf("hold pin changes while the designer places pins: %w", err)
	}
	return nil
}

func releaseCrewPins(ctx context.Context, tx execer, groupID int64) error {
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM plan_pin_holds h WHERE h.drawing_group_id = ? AND NOT EXISTS (SELECT 1 FROM case_documents d WHERE d.group_id = h.drawing_group_id AND d.pins_unchecked AND `+latestDocument+`)`, groupID); err != nil {
		return fmt.Errorf("release pin changes: %w", err)
	}
	return nil
}

func (s *Store) FinishPlacingPins(ctx context.Context, documentID int64) error {
	document, err := s.GetDocument(ctx, documentID)
	if err != nil {
		return err
	}
	return releaseCrewPins(ctx, s.db, document.GroupID)
}

var fillCrewPinBaselines = `UPDATE crew_content_views v SET
		   known = CASE WHEN v.known = '' THEN '' ELSE (jsonb_build_object('pins', content.now::jsonb->'pins') || v.known::jsonb)::text END,
		   shown = CASE WHEN v.shown = '' THEN '' ELSE (jsonb_build_object('pins', content.now::jsonb->'pins') || v.shown::jsonb)::text END
		 FROM crew_assignments a CROSS JOIN LATERAL ` + crewContentOnce + ` content
		 WHERE a.id = v.crew_assignment_id AND ((v.known <> '' AND NULLIF(v.known, '')::jsonb->'pins' IS NULL) OR (v.shown <> '' AND NULLIF(v.shown, '')::jsonb->'pins' IS NULL))`
