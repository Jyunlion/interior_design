package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxAirconKindRunes  = 20
	maxAirconPlaceRunes = 40
	maxAirconTextRunes  = 60
	maxAirconNoteRunes  = 100
	maxAirconGroupRunes = 30
	maxAirconQuantity   = 20
	minAirconWatts      = 1000
	maxAirconWatts      = 30000
	clientAirconKind    = "業主想加"
	airconTradeWords    = "空調|冷氣"
	circuitKindWord     = "迴路"
)

var airconWords = regexp.MustCompile(airconTradeWords)

var _ clientListItem[AirconLine] = Aircon{}

var airconList = clientList[Aircon, AirconLine]{
	items: "case_aircons", states: "case_aircon_lists", confirmations: "case_aircon_confirmations", share: ShareAircons,
	columns:   `id, case_id, ` + airconSpecColumns + `, client_note, added_by_client, needs_review, created_at`,
	undecided: `kind = '業主想加' OR cooling_w IS NULL OR '' IN (place, power) OR (kind <> '窗型' AND '' IN (outdoor, drain))`,
	scan:      scanAircon,
	restore:   restoreAircon,
	insert:    insertAircons,
}

const airconSpecColumns = `space, kind, place, quantity, cooling_w, outdoor, drain, power, also_cools, west_sun, top_floor, note`

const airconJSON = `'id', r.id, 'space', r.space, 'kind', r.kind, 'place', r.place, 'quantity', r.quantity, 'coolingW', r.cooling_w,
			'outdoor', r.outdoor, 'drain', r.drain, 'power', r.power, 'alsoCools', r.also_cools, 'westSun', r.west_sun, 'topFloor', r.top_floor, 'note', r.note`

type AirconSpec struct {
	Space     string `json:"space"`
	Kind      string `json:"kind"`
	Place     string `json:"place"`
	Quantity  int    `json:"quantity"`
	CoolingW  *int   `json:"coolingW"`
	Outdoor   string `json:"outdoor"`
	Drain     string `json:"drain"`
	Power     string `json:"power"`
	AlsoCools string `json:"alsoCools"`
	WestSun   bool   `json:"westSun"`
	TopFloor  bool   `json:"topFloor"`
	Note      string `json:"note"`
}

type AirconsInput struct {
	Aircons []AirconSpec `json:"aircons"`
}

type Aircon struct {
	ID     int64 `json:"id"`
	CaseID int64 `json:"-"`
	AirconSpec
	ClientNote    string    `json:"clientNote"`
	AddedByClient bool      `json:"addedByClient"`
	NeedsReview   bool      `json:"needsReview"`
	CreatedAt     time.Time `json:"createdAt"`
}

type AirconLine struct {
	ID int64 `json:"id"`
	AirconSpec
	ClientNote    string `json:"clientNote"`
	AddedByClient bool   `json:"addedByClient"`
}

type AirconConfirmation = ListConfirmation[AirconLine]

type AirconArea struct {
	Space    string `json:"space"`
	AreaCm2  int64  `json:"areaCm2"`
	HeightCm int    `json:"heightCm"`
}

type AirconCircuit struct {
	Space    string `json:"space"`
	Quantity int    `json:"quantity"`
}

type AirconList struct {
	Aircons       []Aircon             `json:"aircons"`
	Areas         []AirconArea         `json:"areas"`
	Circuits      []AirconCircuit      `json:"circuits"`
	WiringListed  bool                 `json:"wiringListed"`
	Awaiting      bool                 `json:"awaiting"`
	Confirmations []AirconConfirmation `json:"confirmations"`
	Rooms         []string             `json:"rooms"`
	SentLines     []AirconLine         `json:"sentLines,omitempty"`
	Ask           *ListAsk[AirconLine] `json:"ask,omitempty"`
	ListLink
}

type ClientAircons = clientListView[AirconLine]

func (spec AirconSpec) normalized() (AirconSpec, error) {
	spec.Space = listSpace(spec.Space)
	for _, text := range spec.texts() {
		*text = strings.TrimSpace(*text)
	}
	switch {
	case spec.Kind == "":
		return spec, fmt.Errorf("%w: aircon kind is required", ErrInvalid)
	case tooLong(spec.Space, maxListSpaceRunes) || tooLong(spec.Kind, maxAirconKindRunes) || tooLong(spec.Drain, maxAirconKindRunes) || tooLong(spec.Power, maxAirconKindRunes) ||
		tooLong(spec.Place, maxAirconPlaceRunes) || tooLong(spec.Outdoor, maxAirconTextRunes) || tooLong(spec.AlsoCools, maxAirconTextRunes) || tooLong(spec.Note, maxAirconNoteRunes):
		return spec, fmt.Errorf("%w: aircon text is too long", ErrInvalid)
	case spec.Quantity < 1 || spec.Quantity > maxAirconQuantity:
		return spec, fmt.Errorf("%w: aircon quantity is out of range", ErrInvalid)
	case !within(spec.CoolingW, minAirconWatts, maxAirconWatts):
		return spec, fmt.Errorf("%w: aircon capacity is out of range", ErrInvalid)
	}
	return spec, nil
}

func coolingText(watts *int) string {
	if watts == nil {
		return ""
	}
	return strconv.FormatFloat(float64(*watts)/1000, 'f', -1, 64) + " kW"
}

func (spec *AirconSpec) texts() []*string {
	return []*string{&spec.Kind, &spec.Place, &spec.Outdoor, &spec.Drain, &spec.Power, &spec.AlsoCools, &spec.Note}
}

func (spec AirconSpec) samePlace(other AirconSpec) bool {
	return foldedText(spec.Space) == foldedText(other.Space) && foldedText(spec.Kind) == foldedText(other.Kind) && foldedText(spec.Place) == foldedText(other.Place)
}

func (aircon Aircon) itemID() int64 {
	return aircon.ID
}

func (aircon Aircon) line() AirconLine {
	return AirconLine{ID: aircon.ID, AirconSpec: aircon.AirconSpec, ClientNote: aircon.ClientNote, AddedByClient: aircon.AddedByClient}
}

func (line AirconLine) lineID() int64 {
	return line.ID
}

func (line AirconLine) noteFromClient() string {
	return line.ClientNote
}

func (line AirconLine) withNote(note string) AirconLine {
	line.ClientNote = note
	return line
}

func (line AirconLine) sameItem(other AirconLine) bool {
	return line.samePlace(other.AirconSpec)
}

func (line AirconLine) listedAs(id int64, byClient bool) AirconLine {
	line.ID, line.AddedByClient = id, byClient
	return line
}

func (line AirconLine) requestedByClient() bool {
	return line.AddedByClient
}

func (line AirconLine) agreedContent() string {
	return fmt.Sprintf("%d %q %q %q %d %s %q %q %q %q %t %t %q", line.ID, line.Space, line.Kind, line.Place, line.Quantity, sizeText(line.CoolingW),
		line.Outdoor, line.Drain, line.Power, line.AlsoCools, line.WestSun, line.TopFloor, line.Note)
}

func (line AirconLine) shownContent() string {
	return fmt.Sprintf("%s %q", line.agreedContent(), line.ClientNote)
}

func (spec AirconSpec) values() []any {
	return []any{spec.Space, spec.Kind, spec.Place, spec.Quantity, spec.CoolingW, spec.Outdoor, spec.Drain, spec.Power, spec.AlsoCools, spec.WestSun, spec.TopFloor, spec.Note}
}

func scanAircon(row rowScanner) (Aircon, error) {
	var aircon Aircon
	var cooling sql.NullInt64
	var createdAt string
	if err := row.Scan(&aircon.ID, &aircon.CaseID, &aircon.Space, &aircon.Kind, &aircon.Place, &aircon.Quantity, &cooling, &aircon.Outdoor, &aircon.Drain, &aircon.Power, &aircon.AlsoCools, &aircon.WestSun, &aircon.TopFloor, &aircon.Note,
		&aircon.ClientNote, &aircon.AddedByClient, &aircon.NeedsReview, &createdAt); err != nil {
		return Aircon{}, err
	}
	aircon.CoolingW = nullableInt(cooling)
	aircon.CreatedAt = mustParseTime(createdAt)
	return aircon, nil
}

func (s *Store) listAircons(ctx context.Context, scope caseScope) (byCase[Aircon], error) {
	return airconList.itemsByCase(ctx, s, scope, func(aircon Aircon) int64 { return aircon.CaseID })
}

func (s *Store) readDoorsAndAircons(ctx context.Context, scope caseScope, found *spaceSources) error {
	const everyLine = `, 'clientNote', r.client_note, 'addedByClient', r.added_by_client, 'needsReview', r.needs_review, 'createdAt', r.created_at) FROM `
	found.doors, found.aircons = byCase[Door]{}, byCase[Aircon]{}
	where, args := scope.filter("r.case_id")
	query := `SELECT 'door', r.id, r.case_id, json_build_object(` + doorJSON + everyLine + `case_doors r WHERE ` + where + `
		UNION ALL SELECT 'aircon', r.id, r.case_id, json_build_object(` + airconJSON + everyLine + `case_aircons r WHERE ` + where + ` ORDER BY 1, 2`
	return eachRow(ctx, s.db, "doors and air conditioners", query, slices.Concat(args, args), func(row rowScanner) error {
		var source placeSource
		var id, caseID int64
		var raw []byte
		if err := row.Scan(&source, &id, &caseID, &raw); err != nil {
			return err
		}
		if source == placeDoor {
			return addDecoded(found.doors, caseID, raw)
		}
		return addDecoded(found.aircons, caseID, raw)
	})
}

func addDecoded[T any](into byCase[T], caseID int64, raw []byte) error {
	var item T
	if err := json.Unmarshal(raw, &item); err != nil {
		return fmt.Errorf("decode list item: %w", err)
	}
	into.add(caseID, item)
	return nil
}

func (s *Store) listAirconConfirmations(ctx context.Context, scope caseScope) (byCase[AirconConfirmation], error) {
	return airconList.confirmationsByCase(ctx, s, scope)
}

func (s *Store) CaseAircons(ctx context.Context, caseID int64) (AirconList, error) {
	var list clientListDetail[Aircon, AirconLine]
	var rooms byCase[Measurement]
	var outlets []Outlet
	err := s.Together(ctx,
		func(ctx context.Context) (err error) { list, err = airconList.detail(ctx, s, caseID); return err },
		func(ctx context.Context) (err error) {
			rooms, err = s.listMeasurements(ctx, oneCase(caseID))
			return err
		},
		func(ctx context.Context) (err error) {
			outlets, err = outletList.queryItems(ctx, s.db, `case_id = ?`, caseID)
			return err
		})
	if err != nil {
		return AirconList{}, err
	}
	return AirconList{Aircons: list.items, Areas: airconAreas(rooms.of(caseID)), Circuits: airconCircuits(outlets), WiringListed: len(outlets) > 0, Awaiting: list.awaiting, Confirmations: list.confirmations,
		Rooms: list.rooms, SentLines: list.sentLines, Ask: list.ask, ListLink: list.link}, nil
}

func airconAreas(rooms []Measurement) []AirconArea {
	areas := make([]AirconArea, len(rooms))
	for i, room := range rooms {
		areas[i] = AirconArea{Space: room.Name, AreaCm2: int64(room.LengthCm) * int64(room.WidthCm), HeightCm: room.HeightCm}
	}
	return areas
}

func airconCircuits(outlets []Outlet) []AirconCircuit {
	circuits := []AirconCircuit{}
	for _, outlet := range outlets {
		if strings.Contains(outlet.Kind, circuitKindWord) && airconWords.MatchString(outlet.Kind+outlet.Purpose+outlet.Note) {
			circuits = append(circuits, AirconCircuit{Space: outlet.Space, Quantity: outlet.Quantity})
		}
	}
	return circuits
}

func (s *Store) circuitsForAircons(ctx context.Context, caseID int64) ([]AirconCircuit, error) {
	circuits := []AirconCircuit{}
	err := eachRow(ctx, s.db, "circuits the air conditioners need", `SELECT space, SUM(quantity) FROM case_aircons WHERE case_id = ? AND power LIKE '%`+circuitKindWord+`%' GROUP BY space ORDER BY MIN(id)`, []any{caseID}, func(row rowScanner) error {
		var circuit AirconCircuit
		err := row.Scan(&circuit.Space, &circuit.Quantity)
		circuits = append(circuits, circuit)
		return err
	})
	return circuits, err
}

func (s *Store) AirconSources(ctx context.Context, caseID int64) ([]ListSource, error) {
	return airconList.sources(ctx, s, caseID)
}

func (s *Store) ClientAircons(ctx context.Context, caseID int64) (ClientAircons, error) {
	state, err := airconList.load(ctx, s.db, caseID)
	return state.clientView(), err
}

func (s *Store) PreviewAircons(ctx context.Context, caseID int64) (ClientAircons, error) {
	state, err := airconList.load(ctx, s.db, caseID)
	return state.preview(), err
}

func (s *Store) airconsAfter(ctx context.Context, caseID int64, err error) (AirconList, error) {
	if err != nil {
		return AirconList{}, err
	}
	return answer(s, AirconList{}, func() (AirconList, error) { return s.CaseAircons(ctx, caseID) })
}

func (s *Store) AddAircons(ctx context.Context, caseID int64, input AirconsInput) (AirconList, error) {
	lines := make([]AirconLine, len(input.Aircons))
	for i, spec := range input.Aircons {
		spec, err := spec.normalized()
		if err != nil {
			return AirconList{}, err
		}
		lines[i] = AirconLine{AirconSpec: spec}
	}
	return s.airconsAfter(ctx, caseID, addListLines(ctx, s, airconList, caseID, lines))
}

func insertAircons(ctx context.Context, tx *Tx, caseID int64, lines []AirconLine, now string) ([]int64, error) {
	rows := make([][]any, len(lines))
	for i, line := range lines {
		rows[i] = append(append([]any{caseID}, line.values()...), line.AddedByClient, line.AddedByClient, now)
	}
	return addRows(ctx, tx, "aircons", `case_aircons (case_id, `+airconSpecColumns+`, added_by_client, needs_review, created_at)`, `(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, rows)
}

func restoreAircon(ctx context.Context, tx *Tx, caseID int64, line AirconLine, now string) error {
	args := append(append([]any{line.ID, caseID}, line.values()...), line.ClientNote, line.AddedByClient, now)
	if _, err := tx.ExecContext(ctx, `INSERT INTO case_aircons (id, case_id, `+airconSpecColumns+`, client_note, added_by_client, needs_review, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?)`, args...); err != nil {
		return fmt.Errorf("restore aircon: %w", err)
	}
	return nil
}

func (s *Store) UpdateAircon(ctx context.Context, id int64, spec AirconSpec) (AirconList, error) {
	spec, err := spec.normalized()
	if err != nil {
		return AirconList{}, err
	}
	caseID, err := airconList.changeItem(ctx, s, id, func(tx *Tx, state *clientListState[Aircon, AirconLine]) error {
		if slices.ContainsFunc(state.items, func(aircon Aircon) bool { return aircon.ID != id && spec.samePlace(aircon.AirconSpec) }) {
			return fmt.Errorf("%w: this space already lists the same aircon", ErrInvalid)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE case_aircons SET (`+airconSpecColumns+`, needs_review) = (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE) WHERE id = ?`,
			append(spec.values(), id)...); err != nil {
			return fmt.Errorf("update aircon: %w", err)
		}
		return nil
	})
	return s.airconsAfter(ctx, caseID, err)
}

func (s *Store) DeleteAircon(ctx context.Context, id int64) (AirconList, error) {
	caseID, err := airconList.deleteItem(ctx, s, id)
	return s.airconsAfter(ctx, caseID, err)
}

func (s *Store) MarkAirconsReviewed(ctx context.Context, caseID int64) (AirconList, error) {
	return s.airconsAfter(ctx, caseID, airconList.markReviewed(ctx, s, caseID))
}

func (s *Store) ShareAircons(ctx context.Context, caseID int64) (AirconList, error) {
	return s.airconsAfter(ctx, caseID, airconList.shareWithClient(ctx, s, caseID))
}

func (s *Store) RecordAirconsReminder(ctx context.Context, caseID int64) (AirconList, error) {
	return s.airconsAfter(ctx, caseID, airconList.recordReminder(ctx, s, caseID))
}

type AirconAddition struct {
	Space string `json:"space"`
	Place string `json:"place"`
}

type AirconsReply struct {
	Seen  string           `json:"seen"`
	Notes []ListNoteInput  `json:"notes"`
	Added []AirconAddition `json:"added"`
}

func (addition AirconAddition) line() (AirconLine, error) {
	if strings.TrimSpace(addition.Place) == "" {
		return AirconLine{}, fmt.Errorf("%w: requested aircon is required", ErrInvalid)
	}
	spec, err := AirconSpec{Space: addition.Space, Kind: clientAirconKind, Quantity: 1, Place: addition.Place}.normalized()
	return AirconLine{AirconSpec: spec, AddedByClient: true}, err
}

func (s *Store) ConfirmAircons(ctx context.Context, caseID int64, by Requester, reply AirconsReply) error {
	return confirmWithRequests(ctx, s, airconList, caseID, by, reply.listReply(), reply.requested)
}

func (s *Store) AskAirconsChange(ctx context.Context, caseID int64, by Requester, message string, reply AirconsReply) error {
	return askWithRequests(ctx, s, airconList, caseID, by, message, reply.listReply(), reply.requested)
}

func (reply AirconsReply) listReply() listReply {
	return listReply{seen: reply.Seen, notes: reply.Notes, added: len(reply.Added)}
}

func (reply AirconsReply) requested() ([]AirconLine, error) {
	return requestedLines(reply.Added, AirconAddition.line)
}

type CrewAirconLine struct {
	ID int64 `json:"id"`
	AirconSpec
}

type CrewAircon struct {
	CrewAirconLine
	Checking bool `json:"checking,omitempty"`
}

type CrewAircons struct {
	Lines       []CrewAircon `json:"lines"`
	ConfirmedAt *time.Time   `json:"confirmedAt"`
	Version     int          `json:"version,omitempty"`
	Revising    bool         `json:"revising,omitempty"`
}

func installsAircons(trade string) bool {
	return slices.ContainsFunc(domain.SplitTrades(trade), func(part string) bool { return wiresOutlets(part) || airconWords.MatchString(part) })
}

func (s *Store) CrewAircons(ctx context.Context, assignment CrewAssignment) (*CrewAircons, error) {
	if !installsAircons(assignment.Trade) {
		return nil, nil
	}
	state, err := airconList.load(ctx, s.db, assignment.CaseID)
	if err != nil {
		return nil, err
	}
	revising := state.unsent() || state.awaiting()
	if state.confirmed == nil {
		if !revising {
			return nil, nil
		}
		return &CrewAircons{Lines: []CrewAircon{}, Revising: true}, nil
	}
	shown := &CrewAircons{Lines: []CrewAircon{}, ConfirmedAt: &state.confirmed.ConfirmedAt, Version: state.confirmed.Version, Revising: revising}
	if len(state.sent) == 0 {
		return shown, nil
	}
	for _, line := range state.confirmed.Lines {
		index := state.index(line.ID)
		shown.Lines = append(shown.Lines, CrewAircon{CrewAirconLine: CrewAirconLine{ID: line.ID, AirconSpec: line.AirconSpec}, Checking: index >= 0 && state.items[index].NeedsReview})
	}
	return shown, nil
}
