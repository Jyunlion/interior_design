package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type SpaceKind string

const (
	SpaceRoom     SpaceKind = "room"
	SpaceWhole    SpaceKind = "whole"
	SpaceUnplaced SpaceKind = "unplaced"

	unplacedSpace       = "未分空間"
	maxSpaceSiteLogs    = 200
	maxSpaceSitePhotos  = 12
	maxPhotosOfOneVisit = 4
)

var listedAmount = regexp.MustCompile(` (?:寬 )?[\d.,]+ [^\d\s]+(?:（.*）)?$`)

type SpaceChoice struct {
	SurfaceChoice
	PhotoIDs []int64 `json:"photoIds"`
}

type SpaceBoard struct {
	ProposalID  int64           `json:"proposalId"`
	Title       string          `json:"title"`
	Option      string          `json:"option"`
	Decided     bool            `json:"decided"`
	Name        string          `json:"name"`
	Description string          `json:"description"`
	Colors      []ProposalColor `json:"colors"`
	Items       []ProposalItem  `json:"items"`
}

type SpaceQuoteLine struct {
	Trade         string `json:"trade"`
	Name          string `json:"name"`
	Unit          string `json:"unit"`
	QuantityMilli int64  `json:"quantityMilli"`
	UnitPrice     int64  `json:"unitPrice"`
	BrandModel    string `json:"brandModel"`
	Amount        int64  `json:"amount"`
}

type SpaceSitePhoto struct {
	ID      int64  `json:"id"`
	TakenOn string `json:"takenOn"`
	Summary string `json:"summary"`
}

type SpaceSheet struct {
	Name       string           `json:"name"`
	Kind       SpaceKind        `json:"kind"`
	Names      []string         `json:"names"`
	Rooms      []Measurement    `json:"rooms"`
	Boards     []SpaceBoard     `json:"boards"`
	Needs      []Need           `json:"needs"`
	Surfaces   []SurfaceFinish  `json:"surfaces"`
	Choices    []int64          `json:"choices"`
	Cabinets   []Cabinet        `json:"cabinets"`
	Outlets    []Outlet         `json:"outlets"`
	Lights     []Light          `json:"lights"`
	Doors      []Door           `json:"doors"`
	Aircons    []Aircon         `json:"aircons"`
	Items      []ClientItem     `json:"items"`
	QuoteLines []SpaceQuoteLine `json:"quoteLines"`
	Subtotal   int64            `json:"subtotal"`
	Punches    []PunchItem      `json:"punches"`
	Spots      []PhotoSpot      `json:"spots"`
	SitePhotos []SpaceSitePhoto `json:"sitePhotos"`
}

type SpacesQuote struct {
	ID      int64       `json:"id"`
	Version int64       `json:"version"`
	Status  QuoteStatus `json:"status"`
	Changes int         `json:"changes"`
}

type CaseSpaces struct {
	CaseName   string        `json:"caseName"`
	ClientName string        `json:"clientName"`
	Archived   bool          `json:"archived"`
	Quote      *SpacesQuote  `json:"quote"`
	Choices    []SpaceChoice `json:"choices"`
	Spaces     []SpaceSheet  `json:"spaces"`
}

type spaceSources struct {
	rooms      byCase[Measurement]
	needs      byCase[Need]
	outlets    byCase[Outlet]
	cabinets   byCase[Cabinet]
	lights     byCase[Light]
	doors      byCase[Door]
	aircons    byCase[Aircon]
	surfaces   byCase[SurfaceFinish]
	selections byCase[Selection]
	items      byCase[ClientItem]
	punches    byCase[PunchItem]
	spots      byCase[PhotoSpot]
	boards     byCase[SpaceBoard]
	logs       []SiteLog
	quote      *SpacesQuote
	lines      byCase[domain.LineItem]
}

func (s *Store) CaseSpaces(ctx context.Context, caseID int64) (CaseSpaces, error) {
	c, err := s.GetCase(ctx, caseID)
	if err != nil {
		return CaseSpaces{}, err
	}
	var found spaceSources
	scope := oneCase(caseID)
	err = s.Together(WithCaseReads(WithLoadedCase(ctx, c), caseID),
		func(ctx context.Context) (err error) {
			found.selections, err = s.listSelections(ctx, scope)
			return err
		},
		func(ctx context.Context) (err error) { found.punches, err = s.listPunchItems(ctx, scope); return err },
		func(ctx context.Context) (err error) { found.logs, err = s.siteLogsWithPhotos(ctx, scope); return err },
		func(ctx context.Context) (err error) { found.boards, err = s.leadingBoards(ctx, scope); return err },
		func(ctx context.Context) error { return s.readSpacesQuote(ctx, caseID, &found) },
		func(ctx context.Context) (err error) { found.rooms, err = s.listMeasurements(ctx, scope); return err },
		func(ctx context.Context) (err error) { found.needs, err = s.listNeeds(ctx, scope); return err },
		func(ctx context.Context) (err error) { found.outlets, err = s.listOutlets(ctx, scope); return err },
		func(ctx context.Context) (err error) { found.cabinets, err = s.listCabinets(ctx, scope); return err },
		func(ctx context.Context) (err error) { found.lights, err = s.listLights(ctx, scope); return err },
		func(ctx context.Context) error { return s.readDoorsAndAircons(ctx, scope, &found) },
		func(ctx context.Context) (err error) {
			found.surfaces, err = s.listSurfaceFinishes(ctx, scope)
			return err
		},
		func(ctx context.Context) (err error) { found.items, err = s.listClientItems(ctx, scope); return err },
		func(ctx context.Context) (err error) { found.spots, err = s.listPhotoSpots(ctx, scope); return err })
	if err != nil {
		return CaseSpaces{}, err
	}
	return found.spacesOf(c), nil
}

func (s *Store) siteLogsWithPhotos(ctx context.Context, scope caseScope) ([]SiteLog, error) {
	photos, err := photoIDsByOwner(ctx, s.db, photoOwnerSiteLog, scope)
	if err != nil {
		return nil, err
	}
	logs := []SiteLog{}
	err = eachRow(ctx, s.db, "site logs with photos", `SELECT `+siteLogColumns+` FROM site_logs WHERE case_id = ? AND summary <> '' AND NOT from_intake
		AND EXISTS (SELECT 1 FROM photos p WHERE p.site_log_id = site_logs.id) ORDER BY log_date DESC, id DESC LIMIT ?`, []any{scope.id, maxSpaceSiteLogs},
		func(row rowScanner) error {
			log, err := scanSiteLog(row)
			log.PhotoIDs = nonNilIDs(photos[log.ID])
			logs = append(logs, log)
			return err
		})
	return logs, err
}

func leadingOptionsIn(scope caseScope) (string, []any) {
	where, args := scope.filter("lead.case_id")
	return `o.id IN (SELECT DISTINCT ON (lead.group_id) ao.id FROM design_proposals lead JOIN design_proposal_options ao ON ao.proposal_id = lead.id WHERE ` + where + `
	ORDER BY lead.group_id, (lead.status = '` + string(ProposalConfirmed) + `' AND ao.chosen) DESC, ao.chosen_in_person DESC, lead.version DESC, ao.position)`, args
}

const settledOption = `((p.status = '` + string(ProposalConfirmed) + `' AND o.chosen) OR o.chosen_in_person)`

func (s *Store) leadingBoards(ctx context.Context, scope caseScope) (byCase[SpaceBoard], error) {
	leading, args := leadingOptionsIn(scope)
	sections, err := proposalSectionsByOption(ctx, s.db, leading, args)
	if err != nil {
		return nil, err
	}
	boards := byCase[SpaceBoard]{}
	err = eachRow(ctx, s.db, "leading proposal options",
		`SELECT p.case_id, o.id, p.id, p.title, o.name, `+settledOption+` AS decided FROM design_proposal_options o JOIN design_proposals p ON p.id = o.proposal_id
		 WHERE `+leading+` ORDER BY decided DESC, p.group_id DESC`, args,
		func(row rowScanner) error {
			var caseID, optionID int64
			var board SpaceBoard
			if err := row.Scan(&caseID, &optionID, &board.ProposalID, &board.Title, &board.Option, &board.Decided); err != nil {
				return err
			}
			for _, section := range sections[optionID] {
				board.Name, board.Description, board.Colors, board.Items = section.Name, section.Description, section.Colors, section.Items
				boards.add(caseID, board)
			}
			return nil
		})
	return boards, err
}

func (s *Store) readSpacesQuote(ctx context.Context, caseID int64, found *spaceSources) error {
	var quote SpacesQuote
	err := s.db.QueryRowContext(ctx, `SELECT q.id, q.version, q.status, (SELECT COUNT(*) FROM change_orders o WHERE o.case_id = q.case_id AND o.status = ? AND q.status = ?)
		FROM quotes q WHERE q.case_id = ? ORDER BY (q.status = ?) DESC, q.version DESC LIMIT 1`,
		ChangeOrderApproved, QuoteConfirmed, caseID, QuoteConfirmed).Scan(&quote.ID, &quote.Version, &quote.Status, &quote.Changes)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("find the quote of the spaces: %w", err)
	}
	quoted, changes := []domain.LineItem{}, [][]domain.LineItem{}
	lastChange := int64(0)
	err = eachRow(ctx, s.db, "quote lines by space", `SELECT 0, position, `+lineItemColumns+` FROM line_items WHERE owner_kind = ? AND owner_id = ?
		UNION ALL SELECT owner_id, position, `+lineItemColumns+` FROM line_items WHERE owner_kind = ? AND ? AND owner_id IN (SELECT id FROM change_orders WHERE case_id = ? AND status = ?)
		ORDER BY 1, 2`, []any{ownerQuote, quote.ID, ownerChangeOrder, quote.Status == QuoteConfirmed, caseID, ChangeOrderApproved},
		func(row rowScanner) error {
			var changeID, position int64
			var item domain.LineItem
			err := row.Scan(append([]any{&changeID, &position}, lineItemTargets(&item)...)...)
			switch {
			case changeID == 0:
				quoted = append(quoted, item)
			case changeID != lastChange:
				lastChange, changes = changeID, append(changes, []domain.LineItem{item})
			default:
				changes[len(changes)-1] = append(changes[len(changes)-1], item)
			}
			return err
		})
	found.quote, found.lines = &quote, byCase[domain.LineItem]{caseID: domain.FinalScope(quoted, changes)}
	return err
}

type spaceSheets struct {
	book     *domain.SpaceBook
	rooms    []*SpaceSheet
	whole    *SpaceSheet
	unplaced *SpaceSheet
}

func newSpaceSheet(name string, kind SpaceKind) *SpaceSheet {
	return &SpaceSheet{Name: name, Kind: kind, Names: []string{}, Rooms: []Measurement{}, Boards: []SpaceBoard{}, Needs: []Need{}, Surfaces: []SurfaceFinish{}, Choices: []int64{}, Cabinets: []Cabinet{},
		Outlets: []Outlet{}, Lights: []Light{}, Doors: []Door{}, Aircons: []Aircon{}, Items: []ClientItem{}, QuoteLines: []SpaceQuoteLine{}, Punches: []PunchItem{}, Spots: []PhotoSpot{}, SitePhotos: []SpaceSitePhoto{}}
}

func newSpaceSheets(rooms []Measurement) *spaceSheets {
	names := make([]string, len(rooms))
	for i, room := range rooms {
		names[i] = room.Name
	}
	return &spaceSheets{book: domain.NewSpaceBook(names), whole: newSpaceSheet(wholeHomeSpace, SpaceWhole), unplaced: newSpaceSheet(unplacedSpace, SpaceUnplaced)}
}

func (sheets *spaceSheets) room(at int, found bool) *SpaceSheet {
	if !found {
		return sheets.unplaced
	}
	for len(sheets.rooms) < sheets.book.Len() {
		sheets.rooms = append(sheets.rooms, newSpaceSheet("", SpaceRoom))
	}
	return sheets.rooms[at]
}

func (sheets *spaceSheets) named(space string) *SpaceSheet {
	if domain.ItemSpace(space) == "" && strings.TrimSpace(space) != "" {
		return sheets.whole
	}
	return sheets.room(sheets.book.Add(space))
}

func (sheets *spaceSheets) ofQuoteLine(line domain.LineItem) *SpaceSheet {
	if line.Space != "" || line.ListDetail == "" {
		return sheets.named(line.Space)
	}
	var only *SpaceSheet
	for _, part := range strings.Split(line.ListDetail, "、") {
		sheet := sheets.described(listedAmount.ReplaceAllString(part, ""))
		if only != nil && only != sheet {
			return sheets.whole
		}
		only = sheet
	}
	return only
}

func (sheets *spaceSheets) described(text string) *SpaceSheet {
	if domain.IsWholeHome(strings.TrimSpace(text)) {
		return sheets.whole
	}
	return sheets.room(sheets.book.Place(text))
}

func (sheets *spaceSheets) ofBoard(section string) *SpaceSheet {
	if section = strings.TrimSpace(section); section == "" || strings.HasPrefix(section, "整") {
		return sheets.whole
	}
	return sheets.described(section)
}

func (sheets *spaceSheets) ofItem(item ClientItem) *SpaceSheet {
	for _, text := range []string{item.Name, item.SpecNote} {
		if at, found := sheets.book.Mentioned(text); found {
			return sheets.room(at, true)
		}
	}
	name := foldedText(item.Name)
	if utf8.RuneCountInString(name) < 2 {
		return sheets.unplaced
	}
	var only *SpaceSheet
	for _, sheet := range sheets.rooms {
		planned := slices.ContainsFunc(sheet.Outlets, func(outlet Outlet) bool { return strings.Contains(foldedText(outlet.Purpose), name) }) ||
			slices.ContainsFunc(sheet.Cabinets, func(cabinet Cabinet) bool { return strings.Contains(foldedText(cabinet.Name), name) })
		if planned && only != nil {
			return sheets.unplaced
		}
		if planned {
			only = sheet
		}
	}
	if only == nil {
		return sheets.unplaced
	}
	return only
}

func (sheet *SpaceSheet) addPhotos(log SiteLog) {
	for i, photoID := range log.PhotoIDs {
		if i == maxPhotosOfOneVisit || len(sheet.SitePhotos) == maxSpaceSitePhotos {
			return
		}
		sheet.SitePhotos = append(sheet.SitePhotos, SpaceSitePhoto{ID: photoID, TakenOn: log.LogDate, Summary: log.Summary})
	}
}

func (sheet *SpaceSheet) holdsSomething() bool {
	return len(sheet.Rooms)+len(sheet.Boards)+len(sheet.Needs)+len(sheet.Surfaces)+len(sheet.Choices)+len(sheet.Cabinets)+len(sheet.Outlets)+len(sheet.Lights)+len(sheet.Doors)+len(sheet.Aircons)+len(sheet.Items)+len(sheet.QuoteLines)+
		len(sheet.Punches)+len(sheet.Spots)+len(sheet.SitePhotos) > 0
}

func (found CaseSpaces) roomCount() int {
	rooms := 0
	for _, sheet := range found.Spaces {
		if sheet.Kind == SpaceRoom {
			rooms++
		}
	}
	return rooms
}

func (sheets *spaceSheets) all() []SpaceSheet {
	filled := []SpaceSheet{}
	for at, sheet := range sheets.rooms {
		sheet.Name, sheet.Names = sheets.book.Name(at), sheets.book.Names(at)
		filled = append(filled, *sheet)
	}
	for _, sheet := range []*SpaceSheet{sheets.whole, sheets.unplaced} {
		if sheet.holdsSomething() {
			filled = append(filled, *sheet)
		}
	}
	return filled
}

func (found spaceSources) spacesOf(c Case) CaseSpaces {
	caseID := c.ID
	sheets := newSpaceSheets(found.rooms.of(caseID))
	for _, room := range found.rooms.of(caseID) {
		sheet := sheets.named(room.Name)
		sheet.Rooms = append(sheet.Rooms, room)
	}
	for _, need := range found.needs.of(caseID) {
		sheet := sheets.named(need.Space)
		sheet.Needs = append(sheet.Needs, need)
	}
	for _, cabinet := range found.cabinets.of(caseID) {
		sheet := sheets.named(cabinet.Space)
		sheet.Cabinets = append(sheet.Cabinets, cabinet)
	}
	for _, outlet := range found.outlets.of(caseID) {
		sheet := sheets.named(outlet.Space)
		sheet.Outlets = append(sheet.Outlets, outlet)
	}
	for _, light := range found.lights.of(caseID) {
		sheet := sheets.named(light.Space)
		sheet.Lights = append(sheet.Lights, light)
	}
	for _, door := range found.doors.of(caseID) {
		sheet := sheets.named(door.Space)
		sheet.Doors = append(sheet.Doors, door)
	}
	for _, aircon := range found.aircons.of(caseID) {
		sheet := sheets.named(aircon.Space)
		sheet.Aircons = append(sheet.Aircons, aircon)
	}
	selections := found.selections.of(caseID)
	choices := surfaceChoices(selections)
	for _, finish := range pointAtChoices(found.surfaces.of(caseID), selections, choices) {
		sheet := sheets.named(finish.Space)
		sheet.Surfaces = append(sheet.Surfaces, finish)
	}
	for _, line := range found.lines.of(caseID) {
		sheet := sheets.ofQuoteLine(line)
		sheet.QuoteLines = append(sheet.QuoteLines, SpaceQuoteLine{Trade: line.Trade, Name: line.Name, Unit: line.Unit, QuantityMilli: line.QuantityMilli, UnitPrice: line.UnitPrice, BrandModel: line.BrandModel, Amount: line.Amount()})
		sheet.Subtotal += line.Amount()
	}
	shown := make([]SpaceChoice, len(choices))
	for i, choice := range choices {
		shown[i] = SpaceChoice{SurfaceChoice: choice, PhotoIDs: photosOfPlace(selections, choice)}
		sheet := sheets.described(choice.Location)
		sheet.Choices = append(sheet.Choices, choice.ID)
	}
	for _, board := range found.boards.of(caseID) {
		sheet := sheets.ofBoard(board.Name)
		sheet.Boards = append(sheet.Boards, board)
	}
	for _, punch := range found.punches.of(caseID) {
		sheet := sheets.described(punch.Location)
		sheet.Punches = append(sheet.Punches, punch)
	}
	for _, item := range found.items.of(caseID) {
		sheet := sheets.ofItem(item)
		sheet.Items = append(sheet.Items, item)
	}
	for _, spot := range found.spots.of(caseID) {
		sheet := sheets.room(sheets.book.FindShot(spot.Name))
		sheet.Spots = append(sheet.Spots, spot)
	}
	for _, log := range found.logs {
		if at, named := sheets.book.Mentioned(log.Summary); named {
			sheets.room(at, true).addPhotos(log)
		}
	}
	return CaseSpaces{CaseName: c.Name, ClientName: c.ClientName, Archived: c.ArchivedAt != nil, Quote: found.quote, Choices: shown, Spaces: sheets.all()}
}

func photosOfPlace(selections []Selection, choice SurfaceChoice) []int64 {
	photos := []int64{}
	for _, selection := range selections {
		if selection.ID == choice.ID || (choice.Status == SurfaceChoiceWaiting && selection.Status == SelectionDraft && selection.Location == choice.Location && selection.Item == choice.Item) {
			photos = append(photos, selection.PhotoIDs...)
		}
	}
	return photos
}
