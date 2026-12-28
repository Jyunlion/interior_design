package store

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxLightKindRunes    = 20
	maxLightPurposeRunes = 40
	maxLightModelRunes   = 60
	maxLightHoleRunes    = 20
	maxLightNoteRunes    = 100
	maxLightGroupRunes   = 30
	maxLightQuantity     = 99
	maxLightLengthCm     = 5000
	maxLightWatts        = 500
	minLightKelvin       = 1800
	maxLightKelvin       = 7000
	clientLightKind      = "業主想加"
	lightOutletKind      = "燈具出線"
	switchKind           = "開關"
	lightingTradeWord    = "燈"
)

var _ clientListItem[LightLine] = Light{}

var lightList = clientList[Light, LightLine]{
	items: "case_lights", states: "case_light_lists", confirmations: "case_light_confirmations", share: ShareLights,
	columns:   `id, case_id, ` + lightSpecColumns + `, client_note, added_by_client, needs_review, created_at`,
	undecided: `kind = '業主想加' OR (kind ~ '燈條|燈帶|線燈|間接光' AND length_cm IS NULL) OR watts IS NULL OR kelvin IS NULL`,
	scan:      scanLight,
	restore:   restoreLight,
	insert:    insertLights,
}

const lightSpecColumns = `space, kind, quantity, length_cm, watts, kelvin, purpose, model, hole, note`

type LightSpec struct {
	Space    string `json:"space"`
	Kind     string `json:"kind"`
	Quantity int    `json:"quantity"`
	LengthCm *int   `json:"lengthCm"`
	Watts    *int   `json:"watts"`
	Kelvin   *int   `json:"kelvin"`
	Purpose  string `json:"purpose"`
	Model    string `json:"model"`
	Hole     string `json:"hole"`
	Note     string `json:"note"`
}

type LightsInput struct {
	Lights []LightSpec `json:"lights"`
}

type Light struct {
	ID     int64 `json:"id"`
	CaseID int64 `json:"-"`
	LightSpec
	ClientNote    string    `json:"clientNote"`
	AddedByClient bool      `json:"addedByClient"`
	NeedsReview   bool      `json:"needsReview"`
	CreatedAt     time.Time `json:"createdAt"`
}

type LightLine struct {
	ID int64 `json:"id"`
	LightSpec
	ClientNote    string `json:"clientNote"`
	AddedByClient bool   `json:"addedByClient"`
}

type LightConfirmation = ListConfirmation[LightLine]

type LightSpace struct {
	Name    string   `json:"name"`
	Names   []string `json:"names"`
	AreaCm2 int64    `json:"areaCm2"`
	Outlets int      `json:"outlets"`
	Switch  bool     `json:"switch"`
}

type LightList struct {
	Lights        []Light             `json:"lights"`
	Spaces        []LightSpace        `json:"spaces"`
	WiringListed  bool                `json:"wiringListed"`
	Awaiting      bool                `json:"awaiting"`
	Confirmations []LightConfirmation `json:"confirmations"`
	Rooms         []string            `json:"rooms"`
	SentLines     []LightLine         `json:"sentLines,omitempty"`
	Ask           *ListAsk[LightLine] `json:"ask,omitempty"`
	ListLink
}

type ClientLights = clientListView[LightLine]

func within(value *int, least, most int) bool {
	return value == nil || (*value >= least && *value <= most)
}

func (spec LightSpec) normalized() (LightSpec, error) {
	spec.Space = listSpace(spec.Space)
	for _, text := range []*string{&spec.Kind, &spec.Purpose, &spec.Model, &spec.Hole, &spec.Note} {
		*text = strings.TrimSpace(*text)
	}
	if spec.LengthCm != nil {
		spec.Quantity = 1
	}
	switch {
	case spec.Kind == "":
		return spec, fmt.Errorf("%w: light kind is required", ErrInvalid)
	case tooLong(spec.Space, maxListSpaceRunes) || tooLong(spec.Kind, maxLightKindRunes) || tooLong(spec.Purpose, maxLightPurposeRunes) || tooLong(spec.Model, maxLightModelRunes) ||
		tooLong(spec.Hole, maxLightHoleRunes) || tooLong(spec.Note, maxLightNoteRunes):
		return spec, fmt.Errorf("%w: light text is too long", ErrInvalid)
	case spec.Quantity < 1 || spec.Quantity > maxLightQuantity:
		return spec, fmt.Errorf("%w: light quantity is out of range", ErrInvalid)
	case !within(spec.LengthCm, 1, maxLightLengthCm):
		return spec, fmt.Errorf("%w: light length is out of range", ErrInvalid)
	case !within(spec.Watts, 1, maxLightWatts):
		return spec, fmt.Errorf("%w: light watts is out of range", ErrInvalid)
	case !within(spec.Kelvin, minLightKelvin, maxLightKelvin):
		return spec, fmt.Errorf("%w: light color temperature is out of range", ErrInvalid)
	}
	return spec, nil
}

func (spec LightSpec) samePlace(other LightSpec) bool {
	return foldedText(spec.Space) == foldedText(other.Space) && foldedText(spec.Kind) == foldedText(other.Kind) && foldedText(spec.Purpose) == foldedText(other.Purpose) &&
		sizeText(spec.LengthCm) == sizeText(other.LengthCm) && sizeText(spec.Watts) == sizeText(other.Watts) && sizeText(spec.Kelvin) == sizeText(other.Kelvin)
}

func (light Light) itemID() int64 {
	return light.ID
}

func (light Light) line() LightLine {
	return LightLine{ID: light.ID, LightSpec: light.LightSpec, ClientNote: light.ClientNote, AddedByClient: light.AddedByClient}
}

func (line LightLine) lineID() int64 {
	return line.ID
}

func (line LightLine) noteFromClient() string {
	return line.ClientNote
}

func (line LightLine) withNote(note string) LightLine {
	line.ClientNote = note
	return line
}

func (line LightLine) sameItem(other LightLine) bool {
	return line.samePlace(other.LightSpec)
}

func (line LightLine) listedAs(id int64, byClient bool) LightLine {
	line.ID, line.AddedByClient = id, byClient
	return line
}

func (line LightLine) requestedByClient() bool {
	return line.AddedByClient
}

func (line LightLine) agreedContent() string {
	return fmt.Sprintf("%d %q %q %d %s %s %s %q %q %q %q", line.ID, line.Space, line.Kind, line.Quantity, sizeText(line.LengthCm), sizeText(line.Watts), sizeText(line.Kelvin),
		line.Purpose, line.Model, line.Hole, line.Note)
}

func (line LightLine) shownContent() string {
	return fmt.Sprintf("%s %q", line.agreedContent(), line.ClientNote)
}

func (spec LightSpec) values() []any {
	return []any{spec.Space, spec.Kind, spec.Quantity, spec.LengthCm, spec.Watts, spec.Kelvin, spec.Purpose, spec.Model, spec.Hole, spec.Note}
}

func scanLight(row rowScanner) (Light, error) {
	var light Light
	var length, watts, kelvin sql.NullInt64
	var createdAt string
	if err := row.Scan(&light.ID, &light.CaseID, &light.Space, &light.Kind, &light.Quantity, &length, &watts, &kelvin, &light.Purpose, &light.Model, &light.Hole, &light.Note,
		&light.ClientNote, &light.AddedByClient, &light.NeedsReview, &createdAt); err != nil {
		return Light{}, err
	}
	light.LengthCm, light.Watts, light.Kelvin = nullableInt(length), nullableInt(watts), nullableInt(kelvin)
	light.CreatedAt = mustParseTime(createdAt)
	return light, nil
}

func (s *Store) listLights(ctx context.Context, scope caseScope) (byCase[Light], error) {
	return lightList.itemsByCase(ctx, s, scope, func(light Light) int64 { return light.CaseID })
}

func (s *Store) listLightConfirmations(ctx context.Context, scope caseScope) (byCase[LightConfirmation], error) {
	return lightList.confirmationsByCase(ctx, s, scope)
}

func (s *Store) CaseLights(ctx context.Context, caseID int64) (LightList, error) {
	var list clientListDetail[Light, LightLine]
	var rooms byCase[Measurement]
	var outlets []Outlet
	err := s.Together(ctx,
		func(ctx context.Context) (err error) { list, err = lightList.detail(ctx, s, caseID); return err },
		func(ctx context.Context) (err error) {
			rooms, err = s.listMeasurements(ctx, oneCase(caseID))
			return err
		},
		func(ctx context.Context) (err error) {
			outlets, err = outletList.queryItems(ctx, s.db, `case_id = ?`, caseID)
			return err
		})
	if err != nil {
		return LightList{}, err
	}
	return LightList{Lights: list.items, Spaces: lightSpaces(rooms.of(caseID), outlets, list.items), WiringListed: len(outlets) > 0, Awaiting: list.awaiting, Confirmations: list.confirmations, Rooms: list.rooms,
		SentLines: list.sentLines, Ask: list.ask, ListLink: list.link}, nil
}

type lightSpaceBook struct {
	book   *domain.SpaceBook
	spaces []*LightSpace
}

func (listed *lightSpaceBook) at(space string) *LightSpace {
	if domain.ItemSpace(space) == "" {
		return nil
	}
	index, found := listed.book.Add(space)
	if !found {
		return nil
	}
	for len(listed.spaces) < listed.book.Len() {
		listed.spaces = append(listed.spaces, &LightSpace{})
	}
	return listed.spaces[index]
}

func (listed *lightSpaceBook) all() []LightSpace {
	spaces := make([]LightSpace, len(listed.spaces))
	for i, space := range listed.spaces {
		space.Name, space.Names = listed.book.Name(i), listed.book.Names(i)
		spaces[i] = *space
	}
	return spaces
}

func lightSpaces(rooms []Measurement, outlets []Outlet, lights []Light) []LightSpace {
	names := make([]string, len(rooms))
	for i, room := range rooms {
		names[i] = room.Name
	}
	listed := &lightSpaceBook{book: domain.NewSpaceBook(names)}
	for _, room := range rooms {
		if space := listed.at(room.Name); space != nil {
			space.AreaCm2 += int64(room.LengthCm) * int64(room.WidthCm)
		}
	}
	for _, outlet := range outlets {
		space := listed.at(outlet.Space)
		if space == nil {
			continue
		}
		if foldedText(outlet.Kind) == lightOutletKind {
			space.Outlets += outlet.Quantity
		}
		space.Switch = space.Switch || strings.Contains(outlet.Kind, switchKind)
	}
	for _, light := range lights {
		listed.at(light.Space)
	}
	return listed.all()
}

func (s *Store) LightSources(ctx context.Context, caseID int64) ([]ListSource, error) {
	return lightList.sources(ctx, s, caseID)
}

func (s *Store) ClientLights(ctx context.Context, caseID int64) (ClientLights, error) {
	state, err := lightList.load(ctx, s.db, caseID)
	return state.clientView(), err
}

func (s *Store) PreviewLights(ctx context.Context, caseID int64) (ClientLights, error) {
	state, err := lightList.load(ctx, s.db, caseID)
	return state.preview(), err
}

func (s *Store) lightsAfter(ctx context.Context, caseID int64, err error) (LightList, error) {
	if err != nil {
		return LightList{}, err
	}
	return answer(s, LightList{}, func() (LightList, error) { return s.CaseLights(ctx, caseID) })
}

func (s *Store) AddLights(ctx context.Context, caseID int64, input LightsInput) (LightList, error) {
	lines := make([]LightLine, len(input.Lights))
	for i, spec := range input.Lights {
		spec, err := spec.normalized()
		if err != nil {
			return LightList{}, err
		}
		lines[i] = LightLine{LightSpec: spec}
	}
	return s.lightsAfter(ctx, caseID, addListLines(ctx, s, lightList, caseID, lines))
}

func insertLights(ctx context.Context, tx *Tx, caseID int64, lines []LightLine, now string) ([]int64, error) {
	rows := make([][]any, len(lines))
	for i, line := range lines {
		rows[i] = append(append([]any{caseID}, line.values()...), line.AddedByClient, line.AddedByClient, now)
	}
	return addRows(ctx, tx, "lights", `case_lights (case_id, `+lightSpecColumns+`, added_by_client, needs_review, created_at)`, `(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, rows)
}

func restoreLight(ctx context.Context, tx *Tx, caseID int64, line LightLine, now string) error {
	args := append(append([]any{line.ID, caseID}, line.values()...), line.ClientNote, line.AddedByClient, now)
	if _, err := tx.ExecContext(ctx, `INSERT INTO case_lights (id, case_id, `+lightSpecColumns+`, client_note, added_by_client, needs_review, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?)`, args...); err != nil {
		return fmt.Errorf("restore light: %w", err)
	}
	return nil
}

func (s *Store) UpdateLight(ctx context.Context, id int64, spec LightSpec) (LightList, error) {
	spec, err := spec.normalized()
	if err != nil {
		return LightList{}, err
	}
	caseID, err := lightList.changeItem(ctx, s, id, func(tx *Tx, state *clientListState[Light, LightLine]) error {
		if slices.ContainsFunc(state.items, func(light Light) bool { return light.ID != id && spec.samePlace(light.LightSpec) }) {
			return fmt.Errorf("%w: this space already lists the same light", ErrInvalid)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE case_lights SET (`+lightSpecColumns+`, needs_review) = (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE) WHERE id = ?`,
			append(spec.values(), id)...); err != nil {
			return fmt.Errorf("update light: %w", err)
		}
		return nil
	})
	return s.lightsAfter(ctx, caseID, err)
}

func (s *Store) DeleteLight(ctx context.Context, id int64) (LightList, error) {
	caseID, err := lightList.deleteItem(ctx, s, id)
	return s.lightsAfter(ctx, caseID, err)
}

func (s *Store) MarkLightsReviewed(ctx context.Context, caseID int64) (LightList, error) {
	return s.lightsAfter(ctx, caseID, lightList.markReviewed(ctx, s, caseID))
}

func (s *Store) ShareLights(ctx context.Context, caseID int64) (LightList, error) {
	return s.lightsAfter(ctx, caseID, lightList.shareWithClient(ctx, s, caseID))
}

func (s *Store) RecordLightsReminder(ctx context.Context, caseID int64) (LightList, error) {
	return s.lightsAfter(ctx, caseID, lightList.recordReminder(ctx, s, caseID))
}

type LightAddition struct {
	Space   string `json:"space"`
	Purpose string `json:"purpose"`
}

type LightsReply struct {
	Seen  string          `json:"seen"`
	Notes []ListNoteInput `json:"notes"`
	Added []LightAddition `json:"added"`
}

func (addition LightAddition) line() (LightLine, error) {
	if strings.TrimSpace(addition.Purpose) == "" {
		return LightLine{}, fmt.Errorf("%w: requested light is required", ErrInvalid)
	}
	spec, err := LightSpec{Space: addition.Space, Kind: clientLightKind, Quantity: 1, Purpose: addition.Purpose}.normalized()
	return LightLine{LightSpec: spec, AddedByClient: true}, err
}

func (s *Store) ConfirmLights(ctx context.Context, caseID int64, by Requester, reply LightsReply) error {
	return confirmWithRequests(ctx, s, lightList, caseID, by, reply.listReply(), reply.requested)
}

func (s *Store) AskLightsChange(ctx context.Context, caseID int64, by Requester, message string, reply LightsReply) error {
	return askWithRequests(ctx, s, lightList, caseID, by, message, reply.listReply(), reply.requested)
}

func (reply LightsReply) listReply() listReply {
	return listReply{seen: reply.Seen, notes: reply.Notes, added: len(reply.Added)}
}

func (reply LightsReply) requested() ([]LightLine, error) {
	return requestedLines(reply.Added, LightAddition.line)
}

type CrewLightLine struct {
	ID int64 `json:"id"`
	LightSpec
}

type CrewLight struct {
	CrewLightLine
	Checking bool `json:"checking,omitempty"`
}

type CrewLights struct {
	Lines       []CrewLight `json:"lines"`
	ConfirmedAt *time.Time  `json:"confirmedAt"`
	Version     int         `json:"version,omitempty"`
	Revising    bool        `json:"revising,omitempty"`
}

func installsLights(trade string) bool {
	return wiresOutlets(trade) || strings.Contains(trade, lightingTradeWord)
}

func (s *Store) CrewLights(ctx context.Context, assignment CrewAssignment) (*CrewLights, error) {
	if !installsLights(assignment.Trade) {
		return nil, nil
	}
	state, err := lightList.load(ctx, s.db, assignment.CaseID)
	if err != nil {
		return nil, err
	}
	revising := state.unsent() || state.awaiting()
	if state.confirmed == nil {
		if !revising {
			return nil, nil
		}
		return &CrewLights{Lines: []CrewLight{}, Revising: true}, nil
	}
	shown := &CrewLights{Lines: []CrewLight{}, ConfirmedAt: &state.confirmed.ConfirmedAt, Version: state.confirmed.Version, Revising: revising}
	if len(state.sent) == 0 {
		return shown, nil
	}
	for _, line := range state.confirmed.Lines {
		index := state.index(line.ID)
		shown.Lines = append(shown.Lines, CrewLight{CrewLightLine: CrewLightLine{ID: line.ID, LightSpec: line.LightSpec}, Checking: index >= 0 && state.items[index].NeedsReview})
	}
	return shown, nil
}
