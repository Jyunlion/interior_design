package store

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type placeSource string

const (
	placeRoom      placeSource = "room"
	placeNeed      placeSource = "need"
	placeOutlet    placeSource = "outlet"
	placeCabinet   placeSource = "cabinet"
	placeLight     placeSource = "light"
	placeDoor      placeSource = "door"
	placeAircon    placeSource = "aircon"
	placeSurface   placeSource = "surface"
	placeSelection placeSource = "selection"
	placeBoard     placeSource = "board"
	placePunch     placeSource = "punch"
	placeItem      placeSource = "item"
	placeSpot      placeSource = "spot"
	placeLine      placeSource = "line"
)

type placeRow struct {
	source         placeSource
	caseID, id     int64
	place, detail  string
	status, answer sql.NullString
}

const placeColumns = `SELECT '%s' AS source, %s AS case_id, %s AS id, %s AS place, %s AS detail, %s AS status, %s AS answered_at, %s AS sort_1, %s AS sort_2 `

func placesFrom(source placeSource, table, position, place, detail string) string {
	return fmt.Sprintf(placeColumns, source, "case_id", "id", place, detail, "NULL", "NULL", position, "id") + `FROM ` + table + ` WHERE `
}

func placesQuery(scope caseScope) (string, []any) {
	where, args := scope.filter("case_id")
	parts, all := []string{}, []any{}
	add := func(query string, args ...any) {
		parts, all = append(parts, query), append(all, args...)
	}
	for _, query := range []string{
		placesFrom(placeRoom, "case_measurements", "position", "name", "''"),
		placesFrom(placeNeed, "client_needs", "0", "space", "''"),
		placesFrom(placeOutlet, "case_outlets", "0", "space", "purpose"),
		placesFrom(placeCabinet, "case_cabinets", "0", "space", "name"),
		placesFrom(placeLight, "case_lights", "0", "space", "purpose"),
		placesFrom(placeDoor, "case_doors", "0", "space", "place"),
		placesFrom(placeAircon, "case_aircons", "0", "space", "place"),
		placesFrom(placeSurface, "case_surfaces", "0", "space", "''"),
		fmt.Sprintf(placeColumns, placeSelection, "case_id", "id", "location", "item", "status", "COALESCE(confirmed_at, rejected_at)", `CASE WHEN status = 'draft' THEN 0 ELSE 1 END`, "id") +
			`FROM material_selections WHERE `,
		placesFrom(placePunch, "punch_items", `CASE WHEN status = 'open' THEN 0 ELSE 1 END`, "location", "''"),
		placesFrom(placeItem, "client_supplied_items", "0", "name", "spec_note"),
		placesFrom(placeSpot, "photo_spots", "0", "name", "''"),
	} {
		add(query+where, args...)
	}
	leading, leadingArgs := leadingOptionsIn(scope)
	add(fmt.Sprintf(placeColumns, placeBoard, "p.case_id", "s.id", "s.name", "''", "NULL", "NULL", `CASE WHEN `+settledOption+` THEN 0 ELSE 1 END`, "-p.group_id")+
		`FROM design_proposal_sections s JOIN design_proposal_options o ON o.id = s.option_id JOIN design_proposals p ON p.id = o.proposal_id WHERE `+leading, leadingArgs...)
	return strings.Join(parts, " UNION ALL "), all
}

func quotedPlacesQuery(scope caseScope) (string, []any) {
	where, args := scope.filter("q.case_id")
	return `SELECT DISTINCT '` + string(placeLine) + `', q.case_id, CAST(0 AS BIGINT), li.space, '', NULL, NULL, 0, 0
		FROM (SELECT DISTINCT ON (q.case_id) q.case_id, q.id FROM quotes q WHERE ` + where + ` ORDER BY q.case_id, (q.status = '` + string(QuoteConfirmed) + `') DESC, q.version DESC) q
		JOIN line_items li ON li.owner_kind = '` + string(ownerQuote) + `' AND li.owner_id = q.id WHERE li.space <> ''`, args
}

func (s *Store) CaseRooms(ctx context.Context, caseID int64) ([]string, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return nil, err
	}
	return s.roomsNamedInCase(ctx, caseID)
}

func (s *Store) roomsNamedInCase(ctx context.Context, caseID int64) ([]string, error) {
	found := newSpaceSources()
	if err := s.readPlacesWithQuotes(ctx, oneCase(caseID), found); err != nil {
		return nil, err
	}
	rooms := []string{}
	for _, sheet := range found.spacesOf(Case{ID: caseID}).Spaces {
		if sheet.Kind == SpaceRoom && !slices.Contains(rooms, sheet.Name) {
			rooms = append(rooms, sheet.Name)
		}
	}
	return rooms, nil
}

func newSpaceSources() *spaceSources {
	return &spaceSources{rooms: byCase[Measurement]{}, needs: byCase[Need]{}, outlets: byCase[Outlet]{}, cabinets: byCase[Cabinet]{}, lights: byCase[Light]{}, doors: byCase[Door]{}, aircons: byCase[Aircon]{}, surfaces: byCase[SurfaceFinish]{}, selections: byCase[Selection]{},
		items: byCase[ClientItem]{}, punches: byCase[PunchItem]{}, spots: byCase[PhotoSpot]{}, boards: byCase[SpaceBoard]{}, lines: byCase[domain.LineItem]{}}
}

func (s *Store) readPlaces(ctx context.Context, scope caseScope, found *spaceSources) error {
	query, args := placesQuery(scope)
	return s.queryPlaces(ctx, query+` ORDER BY case_id, source, sort_1, sort_2, id`, args, found)
}

func (s *Store) readPlacesWithQuotes(ctx context.Context, scope caseScope, found *spaceSources) error {
	query, args := placesQuery(scope)
	quoted, quotedArgs := quotedPlacesQuery(scope)
	return s.queryPlaces(ctx, query+` UNION ALL (`+quoted+`) ORDER BY case_id, source, sort_1, sort_2, id`, append(args, quotedArgs...), found)
}

func (s *Store) queryPlaces(ctx context.Context, query string, args []any, found *spaceSources) error {
	return eachRow(ctx, s.db, "places named in a case", query, args, func(row rowScanner) error {
		var named placeRow
		var sort1, sort2 int64
		if err := row.Scan(&named.source, &named.caseID, &named.id, &named.place, &named.detail, &named.status, &named.answer, &sort1, &sort2); err != nil {
			return err
		}
		found.addPlace(named)
		return nil
	})
}

func (found *spaceSources) addPlace(named placeRow) {
	caseID, place, detail := named.caseID, named.place, named.detail
	switch named.source {
	case placeRoom:
		found.rooms.add(caseID, Measurement{Name: place})
	case placeNeed:
		found.needs.add(caseID, Need{Space: place})
	case placeOutlet:
		found.outlets.add(caseID, Outlet{OutletSpec: OutletSpec{Space: place, Purpose: detail}})
	case placeCabinet:
		found.cabinets.add(caseID, Cabinet{CabinetSpec: CabinetSpec{Space: place, Name: detail}})
	case placeLight:
		found.lights.add(caseID, Light{LightSpec: LightSpec{Space: place, Purpose: detail}})
	case placeDoor:
		found.doors.add(caseID, Door{DoorSpec: DoorSpec{Space: place, Place: detail}})
	case placeAircon:
		found.aircons.add(caseID, Aircon{AirconSpec: AirconSpec{Space: place, Place: detail}})
	case placeSurface:
		found.surfaces.add(caseID, SurfaceFinish{Space: place})
	case placeSelection:
		answered := parseTime(named.answer)
		found.selections.add(caseID, Selection{ID: named.id, Location: place, Item: detail, Status: SelectionStatus(named.status.String), ConfirmedAt: answered, RejectedAt: answered})
	case placeBoard:
		found.boards.add(caseID, SpaceBoard{Name: place})
	case placePunch:
		found.punches.add(caseID, PunchItem{ID: named.id, Location: place})
	case placeItem:
		found.items.add(caseID, ClientItem{Name: place, SpecNote: detail})
	case placeSpot:
		found.spots.add(caseID, PhotoSpot{Name: place})
	case placeLine:
		found.lines.add(caseID, domain.LineItem{Space: place})
	}
}
