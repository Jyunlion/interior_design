package store

import (
	"context"
	"database/sql"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxDoorKindRunes  = 20
	maxDoorPlaceRunes = 40
	maxDoorTextRunes  = 60
	maxDoorNoteRunes  = 100
	maxDoorGroupRunes = 30
	maxDoorQuantity   = 20
	minDoorSizeCm     = 30
	maxDoorSizeCm     = 600
	clientDoorKind    = "業主想加"
	doorTradeWord     = "門"
)

var otherDoorTrade = regexp.MustCompile(`鋁|窗|鐵|捲`)

var _ clientListItem[DoorLine] = Door{}

var doorList = clientList[Door, DoorLine]{
	items: "case_doors", states: "case_door_lists", confirmations: "case_door_confirmations", share: ShareDoors,
	columns:   `id, case_id, ` + doorSpecColumns + `, client_note, added_by_client, needs_review, created_at`,
	undecided: `kind = '業主想加' OR width_cm IS NULL OR height_cm IS NULL OR '' IN (opening, swing, finish, lock)`,
	scan:      scanDoor,
	restore:   restoreDoor,
	insert:    insertDoors,
}

const doorSpecColumns = `space, kind, place, quantity, width_cm, height_cm, opening, swing, finish, lock, stopper, note`

const doorJSON = `'id', r.id, 'space', r.space, 'kind', r.kind, 'place', r.place, 'quantity', r.quantity, 'widthCm', r.width_cm, 'heightCm', r.height_cm,
			'opening', r.opening, 'swing', r.swing, 'finish', r.finish, 'lock', r.lock, 'stopper', r.stopper, 'note', r.note`

type DoorSpec struct {
	Space    string `json:"space"`
	Kind     string `json:"kind"`
	Place    string `json:"place"`
	Quantity int    `json:"quantity"`
	WidthCm  *int   `json:"widthCm"`
	HeightCm *int   `json:"heightCm"`
	Opening  string `json:"opening"`
	Swing    string `json:"swing"`
	Finish   string `json:"finish"`
	Lock     string `json:"lock"`
	Stopper  string `json:"stopper"`
	Note     string `json:"note"`
}

type DoorsInput struct {
	Doors []DoorSpec `json:"doors"`
}

type Door struct {
	ID     int64 `json:"id"`
	CaseID int64 `json:"-"`
	DoorSpec
	ClientNote    string    `json:"clientNote"`
	AddedByClient bool      `json:"addedByClient"`
	NeedsReview   bool      `json:"needsReview"`
	CreatedAt     time.Time `json:"createdAt"`
}

type DoorLine struct {
	ID int64 `json:"id"`
	DoorSpec
	ClientNote    string `json:"clientNote"`
	AddedByClient bool   `json:"addedByClient"`
}

type DoorConfirmation = ListConfirmation[DoorLine]

type Doorway struct {
	Space    string `json:"space"`
	WidthCm  int    `json:"widthCm"`
	HeightCm int    `json:"heightCm"`
	Count    int    `json:"count"`
}

type DoorList struct {
	Doors         []Door             `json:"doors"`
	Doorways      []Doorway          `json:"doorways"`
	Awaiting      bool               `json:"awaiting"`
	Confirmations []DoorConfirmation `json:"confirmations"`
	Rooms         []string           `json:"rooms"`
	SentLines     []DoorLine         `json:"sentLines,omitempty"`
	Ask           *ListAsk[DoorLine] `json:"ask,omitempty"`
	ListLink
}

type ClientDoors = clientListView[DoorLine]

func (spec DoorSpec) normalized() (DoorSpec, error) {
	spec.Space = listSpace(spec.Space)
	for _, text := range spec.texts() {
		*text = strings.TrimSpace(*text)
	}
	switch {
	case spec.Kind == "":
		return spec, fmt.Errorf("%w: door kind is required", ErrInvalid)
	case tooLong(spec.Space, maxListSpaceRunes) || tooLong(spec.Kind, maxDoorKindRunes) || tooLong(spec.Opening, maxDoorKindRunes) || tooLong(spec.Swing, maxDoorKindRunes) ||
		tooLong(spec.Place, maxDoorPlaceRunes) || tooLong(spec.Finish, maxDoorTextRunes) || tooLong(spec.Lock, maxDoorTextRunes) || tooLong(spec.Stopper, maxDoorTextRunes) ||
		tooLong(spec.Note, maxDoorNoteRunes):
		return spec, fmt.Errorf("%w: door text is too long", ErrInvalid)
	case spec.Quantity < 1 || spec.Quantity > maxDoorQuantity:
		return spec, fmt.Errorf("%w: door quantity is out of range", ErrInvalid)
	case !within(spec.WidthCm, minDoorSizeCm, maxDoorSizeCm) || !within(spec.HeightCm, minDoorSizeCm, maxDoorSizeCm):
		return spec, fmt.Errorf("%w: door size is out of range", ErrInvalid)
	}
	return spec, nil
}

func (spec *DoorSpec) texts() []*string {
	return []*string{&spec.Kind, &spec.Place, &spec.Opening, &spec.Swing, &spec.Finish, &spec.Lock, &spec.Stopper, &spec.Note}
}

func (spec DoorSpec) samePlace(other DoorSpec) bool {
	return foldedText(spec.Space) == foldedText(other.Space) && foldedText(spec.Kind) == foldedText(other.Kind) && foldedText(spec.Place) == foldedText(other.Place) &&
		sizeText(spec.WidthCm) == sizeText(other.WidthCm) && sizeText(spec.HeightCm) == sizeText(other.HeightCm) && foldedText(spec.Opening) == foldedText(other.Opening) &&
		foldedText(spec.Swing) == foldedText(other.Swing)
}

func (door Door) itemID() int64 {
	return door.ID
}

func (door Door) line() DoorLine {
	return DoorLine{ID: door.ID, DoorSpec: door.DoorSpec, ClientNote: door.ClientNote, AddedByClient: door.AddedByClient}
}

func (line DoorLine) lineID() int64 {
	return line.ID
}

func (line DoorLine) noteFromClient() string {
	return line.ClientNote
}

func (line DoorLine) withNote(note string) DoorLine {
	line.ClientNote = note
	return line
}

func (line DoorLine) sameItem(other DoorLine) bool {
	return line.samePlace(other.DoorSpec)
}

func (line DoorLine) listedAs(id int64, byClient bool) DoorLine {
	line.ID, line.AddedByClient = id, byClient
	return line
}

func (line DoorLine) requestedByClient() bool {
	return line.AddedByClient
}

func (line DoorLine) agreedContent() string {
	return fmt.Sprintf("%d %q %q %q %d %s %s %q %q %q %q %q %q", line.ID, line.Space, line.Kind, line.Place, line.Quantity, sizeText(line.WidthCm), sizeText(line.HeightCm),
		line.Opening, line.Swing, line.Finish, line.Lock, line.Stopper, line.Note)
}

func (line DoorLine) shownContent() string {
	return fmt.Sprintf("%s %q", line.agreedContent(), line.ClientNote)
}

func (spec DoorSpec) values() []any {
	return []any{spec.Space, spec.Kind, spec.Place, spec.Quantity, spec.WidthCm, spec.HeightCm, spec.Opening, spec.Swing, spec.Finish, spec.Lock, spec.Stopper, spec.Note}
}

func scanDoor(row rowScanner) (Door, error) {
	var door Door
	var width, height sql.NullInt64
	var createdAt string
	if err := row.Scan(&door.ID, &door.CaseID, &door.Space, &door.Kind, &door.Place, &door.Quantity, &width, &height, &door.Opening, &door.Swing, &door.Finish, &door.Lock, &door.Stopper, &door.Note,
		&door.ClientNote, &door.AddedByClient, &door.NeedsReview, &createdAt); err != nil {
		return Door{}, err
	}
	door.WidthCm, door.HeightCm = nullableInt(width), nullableInt(height)
	door.CreatedAt = mustParseTime(createdAt)
	return door, nil
}

func (s *Store) listDoors(ctx context.Context, scope caseScope) (byCase[Door], error) {
	return doorList.itemsByCase(ctx, s, scope, func(door Door) int64 { return door.CaseID })
}

func (s *Store) listDoorConfirmations(ctx context.Context, scope caseScope) (byCase[DoorConfirmation], error) {
	return doorList.confirmationsByCase(ctx, s, scope)
}

func (s *Store) CaseDoors(ctx context.Context, caseID int64) (DoorList, error) {
	var list clientListDetail[Door, DoorLine]
	var rooms byCase[Measurement]
	err := s.Together(ctx,
		func(ctx context.Context) (err error) { list, err = doorList.detail(ctx, s, caseID); return err },
		func(ctx context.Context) (err error) {
			rooms, err = s.listMeasurements(ctx, oneCase(caseID))
			return err
		})
	if err != nil {
		return DoorList{}, err
	}
	return DoorList{Doors: list.items, Doorways: doorwaysOf(rooms.of(caseID)), Awaiting: list.awaiting, Confirmations: list.confirmations, Rooms: list.rooms,
		SentLines: list.sentLines, Ask: list.ask, ListLink: list.link}, nil
}

func doorwaysOf(rooms []Measurement) []Doorway {
	doorways := []Doorway{}
	for _, room := range rooms {
		for _, opening := range room.Openings {
			if opening.Kind == OpeningDoor {
				doorways = append(doorways, Doorway{Space: room.Name, WidthCm: opening.WidthCm, HeightCm: opening.HeightCm, Count: opening.Count})
			}
		}
	}
	return doorways
}

func (s *Store) DoorSources(ctx context.Context, caseID int64) ([]ListSource, error) {
	return doorList.sources(ctx, s, caseID)
}

func (s *Store) ClientDoors(ctx context.Context, caseID int64) (ClientDoors, error) {
	state, err := doorList.load(ctx, s.db, caseID)
	return state.clientView(), err
}

func (s *Store) PreviewDoors(ctx context.Context, caseID int64) (ClientDoors, error) {
	state, err := doorList.load(ctx, s.db, caseID)
	return state.preview(), err
}

func (s *Store) doorsAfter(ctx context.Context, caseID int64, err error) (DoorList, error) {
	if err != nil {
		return DoorList{}, err
	}
	return answer(s, DoorList{}, func() (DoorList, error) { return s.CaseDoors(ctx, caseID) })
}

func (s *Store) AddDoors(ctx context.Context, caseID int64, input DoorsInput) (DoorList, error) {
	lines := make([]DoorLine, len(input.Doors))
	for i, spec := range input.Doors {
		spec, err := spec.normalized()
		if err != nil {
			return DoorList{}, err
		}
		lines[i] = DoorLine{DoorSpec: spec}
	}
	return s.doorsAfter(ctx, caseID, addListLines(ctx, s, doorList, caseID, lines))
}

func insertDoors(ctx context.Context, tx *Tx, caseID int64, lines []DoorLine, now string) ([]int64, error) {
	rows := make([][]any, len(lines))
	for i, line := range lines {
		rows[i] = append(append([]any{caseID}, line.values()...), line.AddedByClient, line.AddedByClient, now)
	}
	return addRows(ctx, tx, "doors", `case_doors (case_id, `+doorSpecColumns+`, added_by_client, needs_review, created_at)`, `(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, rows)
}

func restoreDoor(ctx context.Context, tx *Tx, caseID int64, line DoorLine, now string) error {
	args := append(append([]any{line.ID, caseID}, line.values()...), line.ClientNote, line.AddedByClient, now)
	if _, err := tx.ExecContext(ctx, `INSERT INTO case_doors (id, case_id, `+doorSpecColumns+`, client_note, added_by_client, needs_review, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?)`, args...); err != nil {
		return fmt.Errorf("restore door: %w", err)
	}
	return nil
}

func (s *Store) UpdateDoor(ctx context.Context, id int64, spec DoorSpec) (DoorList, error) {
	spec, err := spec.normalized()
	if err != nil {
		return DoorList{}, err
	}
	caseID, err := doorList.changeItem(ctx, s, id, func(tx *Tx, state *clientListState[Door, DoorLine]) error {
		if slices.ContainsFunc(state.items, func(door Door) bool { return door.ID != id && spec.samePlace(door.DoorSpec) }) {
			return fmt.Errorf("%w: this space already lists the same door", ErrInvalid)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE case_doors SET (`+doorSpecColumns+`, needs_review) = (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE) WHERE id = ?`,
			append(spec.values(), id)...); err != nil {
			return fmt.Errorf("update door: %w", err)
		}
		return nil
	})
	return s.doorsAfter(ctx, caseID, err)
}

func (s *Store) DeleteDoor(ctx context.Context, id int64) (DoorList, error) {
	caseID, err := doorList.deleteItem(ctx, s, id)
	return s.doorsAfter(ctx, caseID, err)
}

func (s *Store) MarkDoorsReviewed(ctx context.Context, caseID int64) (DoorList, error) {
	return s.doorsAfter(ctx, caseID, doorList.markReviewed(ctx, s, caseID))
}

func (s *Store) ShareDoors(ctx context.Context, caseID int64) (DoorList, error) {
	return s.doorsAfter(ctx, caseID, doorList.shareWithClient(ctx, s, caseID))
}

func (s *Store) RecordDoorsReminder(ctx context.Context, caseID int64) (DoorList, error) {
	return s.doorsAfter(ctx, caseID, doorList.recordReminder(ctx, s, caseID))
}

type DoorAddition struct {
	Space string `json:"space"`
	Place string `json:"place"`
}

type DoorsReply struct {
	Seen  string          `json:"seen"`
	Notes []ListNoteInput `json:"notes"`
	Added []DoorAddition  `json:"added"`
}

func (addition DoorAddition) line() (DoorLine, error) {
	if strings.TrimSpace(addition.Place) == "" {
		return DoorLine{}, fmt.Errorf("%w: requested door is required", ErrInvalid)
	}
	spec, err := DoorSpec{Space: addition.Space, Kind: clientDoorKind, Quantity: 1, Place: addition.Place}.normalized()
	return DoorLine{DoorSpec: spec, AddedByClient: true}, err
}

func (s *Store) ConfirmDoors(ctx context.Context, caseID int64, by Requester, reply DoorsReply) error {
	return confirmWithRequests(ctx, s, doorList, caseID, by, reply.listReply(), reply.requested)
}

func (s *Store) AskDoorsChange(ctx context.Context, caseID int64, by Requester, message string, reply DoorsReply) error {
	return askWithRequests(ctx, s, doorList, caseID, by, message, reply.listReply(), reply.requested)
}

func (reply DoorsReply) listReply() listReply {
	return listReply{seen: reply.Seen, notes: reply.Notes, added: len(reply.Added)}
}

func (reply DoorsReply) requested() ([]DoorLine, error) {
	return requestedLines(reply.Added, DoorAddition.line)
}

type CrewDoorLine struct {
	ID int64 `json:"id"`
	DoorSpec
}

type CrewDoor struct {
	CrewDoorLine
	Checking bool `json:"checking,omitempty"`
}

type CrewDoors struct {
	Lines       []CrewDoor `json:"lines"`
	ConfirmedAt *time.Time `json:"confirmedAt"`
	Version     int        `json:"version,omitempty"`
	Revising    bool       `json:"revising,omitempty"`
}

func hangsDoors(trade string) bool {
	return slices.ContainsFunc(domain.SplitTrades(trade), func(part string) bool {
		return domain.SameTrade(part, string(CabinetCarpentry)) || strings.Contains(part, doorTradeWord) && !otherDoorTrade.MatchString(part)
	})
}

func (s *Store) CrewDoors(ctx context.Context, assignment CrewAssignment) (*CrewDoors, error) {
	if !hangsDoors(assignment.Trade) {
		return nil, nil
	}
	state, err := doorList.load(ctx, s.db, assignment.CaseID)
	if err != nil {
		return nil, err
	}
	revising := state.unsent() || state.awaiting()
	if state.confirmed == nil {
		if !revising {
			return nil, nil
		}
		return &CrewDoors{Lines: []CrewDoor{}, Revising: true}, nil
	}
	shown := &CrewDoors{Lines: []CrewDoor{}, ConfirmedAt: &state.confirmed.ConfirmedAt, Version: state.confirmed.Version, Revising: revising}
	if len(state.sent) == 0 {
		return shown, nil
	}
	for _, line := range state.confirmed.Lines {
		index := state.index(line.ID)
		shown.Lines = append(shown.Lines, CrewDoor{CrewDoorLine: CrewDoorLine{ID: line.ID, DoorSpec: line.DoorSpec}, Checking: index >= 0 && state.items[index].NeedsReview})
	}
	return shown, nil
}
