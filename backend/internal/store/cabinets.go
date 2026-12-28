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

type CabinetKind string

const (
	CabinetSystem    CabinetKind = "系統櫃"
	CabinetCarpentry CabinetKind = "木作"
	CabinetKitchen   CabinetKind = "廚具"
	CabinetRequested CabinetKind = "業主想加"
)

type CabinetForm string

const (
	CabinetTall CabinetForm = "高櫃"
	CabinetMid  CabinetForm = "半高櫃"
	CabinetLow  CabinetForm = "矮櫃"
	CabinetWall CabinetForm = "吊櫃"
)

type CabinetHolds string

const (
	HoldsClothes    CabinetHolds = "clothes"
	HoldsHanging    CabinetHolds = "hanging"
	HoldsFolded     CabinetHolds = "folded"
	HoldsShoes      CabinetHolds = "shoes"
	HoldsBooks      CabinetHolds = "books"
	HoldsBedding    CabinetHolds = "bedding"
	HoldsAppliances CabinetHolds = "appliances"
	HoldsOther      CabinetHolds = "other"
)

const (
	maxCabinetNameRunes  = 30
	maxCabinetGroupRunes = 20
	maxCabinetTextRunes  = 60
	maxCabinetNoteRunes  = 100
	maxCabinetWidthCm    = 2000
	maxCabinetDepthCm    = 300
	maxCabinetHeightCm   = 400
)

var (
	cabinetKinds    = []CabinetKind{CabinetSystem, CabinetCarpentry, CabinetKitchen}
	kindsOfOneMaker = []CabinetKind{CabinetSystem, CabinetKitchen}
	cabinetForms    = []CabinetForm{CabinetTall, CabinetMid, CabinetLow, CabinetWall}

	AllCabinetHolds = []CabinetHolds{HoldsClothes, HoldsHanging, HoldsFolded, HoldsShoes, HoldsBooks, HoldsBedding, HoldsAppliances, HoldsOther}
)

var _ clientListItem[CabinetLine] = Cabinet{}

var cabinetList = clientList[Cabinet, CabinetLine]{
	items: "case_cabinets", states: "case_cabinet_lists", confirmations: "case_cabinet_confirmations", share: ShareCabinets,
	columns:   `id, case_id, ` + cabinetSpecColumns + `, client_note, added_by_client, needs_review, created_at`,
	undecided: `kind = '業主想加' OR width_cm IS NULL OR depth_cm IS NULL OR (height_cm IS NULL AND NOT to_ceiling)`,
	scan:      scanCabinet,
	restore:   restoreCabinet,
	insert:    insertCabinets,
}

const cabinetSpecColumns = `space, name, kind, form, width_cm, depth_cm, height_cm, to_ceiling, door, board, hardware, interior, note, holds`

type CabinetSpec struct {
	Space     string      `json:"space"`
	Name      string      `json:"name"`
	Kind      CabinetKind `json:"kind"`
	Form      CabinetForm `json:"form"`
	WidthCm   *int        `json:"widthCm"`
	DepthCm   *int        `json:"depthCm"`
	HeightCm  *int        `json:"heightCm"`
	ToCeiling bool        `json:"toCeiling"`
	Door      string      `json:"door"`
	Board     string      `json:"board"`
	Hardware  string      `json:"hardware"`
	Interior  string      `json:"interior"`
	Note      string      `json:"note"`

	Holds CabinetHolds `json:"holds,omitempty"`
}

type CabinetsInput struct {
	Cabinets []CabinetSpec `json:"cabinets"`
}

type Cabinet struct {
	ID     int64 `json:"id"`
	CaseID int64 `json:"-"`
	CabinetSpec
	ClientNote    string    `json:"clientNote"`
	AddedByClient bool      `json:"addedByClient"`
	NeedsReview   bool      `json:"needsReview"`
	CreatedAt     time.Time `json:"createdAt"`
}

type CabinetLine struct {
	ID int64 `json:"id"`
	CabinetSpec
	ClientNote    string `json:"clientNote"`
	AddedByClient bool   `json:"addedByClient"`
}

type CabinetConfirmation = ListConfirmation[CabinetLine]

type CabinetList struct {
	Cabinets      []Cabinet             `json:"cabinets"`
	Awaiting      bool                  `json:"awaiting"`
	Confirmations []CabinetConfirmation `json:"confirmations"`
	Rooms         []string              `json:"rooms"`
	SentLines     []CabinetLine         `json:"sentLines,omitempty"`
	Ask           *ListAsk[CabinetLine] `json:"ask,omitempty"`
	ListLink
}

type ClientCabinets = clientListView[CabinetLine]

func validCabinetSize(size *int, most int) bool {
	return size == nil || (*size >= 1 && *size <= most)
}

func (spec CabinetSpec) normalized() (CabinetSpec, error) {
	spec.Space, spec.Name = listSpace(spec.Space), strings.TrimSpace(spec.Name)
	for _, text := range []*string{&spec.Door, &spec.Board, &spec.Hardware, &spec.Interior, &spec.Note} {
		*text = strings.TrimSpace(*text)
	}
	if spec.ToCeiling {
		spec.HeightCm = nil
	}
	switch {
	case spec.Name == "":
		return spec, fmt.Errorf("%w: cabinet name is required", ErrInvalid)
	case !slices.Contains(cabinetKinds, spec.Kind):
		return spec, fmt.Errorf("%w: unknown cabinet kind", ErrInvalid)
	case !slices.Contains(cabinetForms, spec.Form):
		return spec, fmt.Errorf("%w: unknown cabinet form", ErrInvalid)
	case !spec.Holds.known():
		return spec, fmt.Errorf("%w: unknown cabinet use", ErrInvalid)
	case !validCabinetSize(spec.WidthCm, maxCabinetWidthCm) || !validCabinetSize(spec.DepthCm, maxCabinetDepthCm) || !validCabinetSize(spec.HeightCm, maxCabinetHeightCm):
		return spec, fmt.Errorf("%w: cabinet size is out of range", ErrInvalid)
	}
	return spec, spec.checkTexts()
}

func (holds CabinetHolds) known() bool {
	return holds == "" || slices.Contains(AllCabinetHolds, holds)
}

func (spec CabinetSpec) checkTexts() error {
	if tooLong(spec.Space, maxListSpaceRunes) || tooLong(spec.Name, maxCabinetNameRunes) || tooLong(spec.Note, maxCabinetNoteRunes) ||
		slices.ContainsFunc([]string{spec.Door, spec.Board, spec.Hardware, spec.Interior}, func(text string) bool { return tooLong(text, maxCabinetTextRunes) }) {
		return fmt.Errorf("%w: cabinet text is too long", ErrInvalid)
	}
	return nil
}

func (spec CabinetSpec) samePlace(other CabinetSpec) bool {
	return foldedText(spec.Space) == foldedText(other.Space) && foldedText(spec.Name) == foldedText(other.Name)
}

func sizeText(size *int) string {
	if size == nil {
		return "-"
	}
	return fmt.Sprint(*size)
}

func (cabinet Cabinet) itemID() int64 {
	return cabinet.ID
}

func (cabinet Cabinet) line() CabinetLine {
	agreed := cabinet.CabinetSpec
	agreed.Holds = ""
	return CabinetLine{ID: cabinet.ID, CabinetSpec: agreed, ClientNote: cabinet.ClientNote, AddedByClient: cabinet.AddedByClient}
}

func (line CabinetLine) lineID() int64 {
	return line.ID
}

func (line CabinetLine) noteFromClient() string {
	return line.ClientNote
}

func (line CabinetLine) withNote(note string) CabinetLine {
	line.ClientNote = note
	return line
}

func (line CabinetLine) sameItem(other CabinetLine) bool {
	return line.samePlace(other.CabinetSpec)
}

func (line CabinetLine) listedAs(id int64, byClient bool) CabinetLine {
	line.ID, line.AddedByClient = id, byClient
	return line
}

func (line CabinetLine) requestedByClient() bool {
	return line.AddedByClient
}

func (line CabinetLine) agreedContent() string {
	return fmt.Sprintf("%d %q %q %q %q %s %s %s %t %q %q %q %q %q", line.ID, line.Space, line.Name, line.Kind, line.Form,
		sizeText(line.WidthCm), sizeText(line.DepthCm), sizeText(line.HeightCm), line.ToCeiling, line.Door, line.Board, line.Hardware, line.Interior, line.Note)
}

func (line CabinetLine) shownContent() string {
	return fmt.Sprintf("%s %q", line.agreedContent(), line.ClientNote)
}

func (spec CabinetSpec) values() []any {
	return []any{spec.Space, spec.Name, spec.Kind, spec.Form, spec.WidthCm, spec.DepthCm, spec.HeightCm, spec.ToCeiling, spec.Door, spec.Board, spec.Hardware, spec.Interior, spec.Note, spec.Holds}
}

func scanCabinet(row rowScanner) (Cabinet, error) {
	var cabinet Cabinet
	var width, depth, height sql.NullInt64
	var createdAt string
	if err := row.Scan(&cabinet.ID, &cabinet.CaseID, &cabinet.Space, &cabinet.Name, &cabinet.Kind, &cabinet.Form, &width, &depth, &height, &cabinet.ToCeiling,
		&cabinet.Door, &cabinet.Board, &cabinet.Hardware, &cabinet.Interior, &cabinet.Note, &cabinet.Holds, &cabinet.ClientNote, &cabinet.AddedByClient, &cabinet.NeedsReview, &createdAt); err != nil {
		return Cabinet{}, err
	}
	cabinet.WidthCm, cabinet.DepthCm, cabinet.HeightCm = nullableInt(width), nullableInt(depth), nullableInt(height)
	cabinet.CreatedAt = mustParseTime(createdAt)
	return cabinet, nil
}

func (s *Store) listCabinets(ctx context.Context, scope caseScope) (byCase[Cabinet], error) {
	return cabinetList.itemsByCase(ctx, s, scope, func(cabinet Cabinet) int64 { return cabinet.CaseID })
}

func (s *Store) listCabinetConfirmations(ctx context.Context, scope caseScope) (byCase[CabinetConfirmation], error) {
	return cabinetList.confirmationsByCase(ctx, s, scope)
}

func (s *Store) CaseCabinets(ctx context.Context, caseID int64) (CabinetList, error) {
	list, err := cabinetList.detail(ctx, s, caseID)
	return CabinetList{Cabinets: list.items, Awaiting: list.awaiting, Confirmations: list.confirmations, Rooms: list.rooms, SentLines: list.sentLines, Ask: list.ask, ListLink: list.link}, err
}

func (s *Store) CabinetSources(ctx context.Context, caseID int64) ([]ListSource, error) {
	return cabinetList.sources(ctx, s, caseID)
}

func withCurrentHolds(state clientListState[Cabinet, CabinetLine], view ClientCabinets) ClientCabinets {
	view.Lines = slices.Clone(view.Lines)
	for i, line := range view.Lines {
		if index := state.index(line.ID); index >= 0 && state.items[index].line().agreedContent() == line.agreedContent() {
			view.Lines[i].Holds = state.items[index].Holds
		}
	}
	return view
}

func (s *Store) ClientCabinets(ctx context.Context, caseID int64) (ClientCabinets, error) {
	state, err := cabinetList.load(ctx, s.db, caseID)
	return withCurrentHolds(state, state.clientView()), err
}

func (s *Store) PreviewCabinets(ctx context.Context, caseID int64) (ClientCabinets, error) {
	state, err := cabinetList.load(ctx, s.db, caseID)
	return withCurrentHolds(state, state.preview()), err
}

func (s *Store) cabinetsAfter(ctx context.Context, caseID int64, err error) (CabinetList, error) {
	if err != nil {
		return CabinetList{}, err
	}
	return answer(s, CabinetList{}, func() (CabinetList, error) { return s.CaseCabinets(ctx, caseID) })
}

func (s *Store) AddCabinets(ctx context.Context, caseID int64, input CabinetsInput) (CabinetList, error) {
	lines := make([]CabinetLine, len(input.Cabinets))
	for i, spec := range input.Cabinets {
		spec, err := spec.normalized()
		if err != nil {
			return CabinetList{}, err
		}
		lines[i] = CabinetLine{CabinetSpec: spec}
	}
	return s.cabinetsAfter(ctx, caseID, addListLines(ctx, s, cabinetList, caseID, lines))
}

func insertCabinets(ctx context.Context, tx *Tx, caseID int64, lines []CabinetLine, now string) ([]int64, error) {
	rows := make([][]any, len(lines))
	for i, line := range lines {
		rows[i] = append(append([]any{caseID}, line.values()...), line.AddedByClient, line.AddedByClient, now)
	}
	return addRows(ctx, tx, "cabinets", `case_cabinets (case_id, `+cabinetSpecColumns+`, added_by_client, needs_review, created_at)`, `(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, rows)
}

func restoreCabinet(ctx context.Context, tx *Tx, caseID int64, line CabinetLine, now string) error {
	args := append(append([]any{line.ID, caseID}, line.values()...), line.ClientNote, line.AddedByClient, now)
	if _, err := tx.ExecContext(ctx, `INSERT INTO case_cabinets (id, case_id, `+cabinetSpecColumns+`, client_note, added_by_client, needs_review, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?)`, args...); err != nil {
		return fmt.Errorf("restore cabinet: %w", err)
	}
	return nil
}

func (s *Store) UpdateCabinet(ctx context.Context, id int64, spec CabinetSpec) (CabinetList, error) {
	spec, err := spec.normalized()
	if err != nil {
		return CabinetList{}, err
	}
	caseID, err := cabinetList.changeItem(ctx, s, id, func(tx *Tx, state *clientListState[Cabinet, CabinetLine]) error {
		if slices.ContainsFunc(state.items, func(cabinet Cabinet) bool { return cabinet.ID != id && spec.samePlace(cabinet.CabinetSpec) }) {
			return fmt.Errorf("%w: this space already lists the same cabinet", ErrInvalid)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE case_cabinets SET (`+cabinetSpecColumns+`, needs_review) = (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE) WHERE id = ?`,
			append(spec.values(), id)...); err != nil {
			return fmt.Errorf("update cabinet: %w", err)
		}
		return nil
	})
	return s.cabinetsAfter(ctx, caseID, err)
}

func (s *Store) DeleteCabinet(ctx context.Context, id int64) (CabinetList, error) {
	caseID, err := cabinetList.deleteItem(ctx, s, id)
	return s.cabinetsAfter(ctx, caseID, err)
}

func (s *Store) MarkCabinetsReviewed(ctx context.Context, caseID int64) (CabinetList, error) {
	return s.cabinetsAfter(ctx, caseID, cabinetList.markReviewed(ctx, s, caseID))
}

func (s *Store) ShareCabinets(ctx context.Context, caseID int64) (CabinetList, error) {
	return s.cabinetsAfter(ctx, caseID, cabinetList.shareWithClient(ctx, s, caseID))
}

func (s *Store) RecordCabinetsReminder(ctx context.Context, caseID int64) (CabinetList, error) {
	return s.cabinetsAfter(ctx, caseID, cabinetList.recordReminder(ctx, s, caseID))
}

type CabinetAddition struct {
	Space string `json:"space"`
	Name  string `json:"name"`
}

type CabinetsReply struct {
	Seen  string            `json:"seen"`
	Notes []ListNoteInput   `json:"notes"`
	Added []CabinetAddition `json:"added"`
}

func (addition CabinetAddition) line() (CabinetLine, error) {
	spec := CabinetSpec{Space: listSpace(addition.Space), Name: strings.TrimSpace(addition.Name), Kind: CabinetRequested}
	if spec.Name == "" {
		return CabinetLine{}, fmt.Errorf("%w: requested cabinet is required", ErrInvalid)
	}
	return CabinetLine{CabinetSpec: spec, AddedByClient: true}, spec.checkTexts()
}

func (s *Store) ConfirmCabinets(ctx context.Context, caseID int64, by Requester, reply CabinetsReply) error {
	return confirmWithRequests(ctx, s, cabinetList, caseID, by, reply.listReply(), reply.requested)
}

func (s *Store) AskCabinetsChange(ctx context.Context, caseID int64, by Requester, message string, reply CabinetsReply) error {
	return askWithRequests(ctx, s, cabinetList, caseID, by, message, reply.listReply(), reply.requested)
}

func (reply CabinetsReply) listReply() listReply {
	return listReply{seen: reply.Seen, notes: reply.Notes, added: len(reply.Added)}
}

func (reply CabinetsReply) requested() ([]CabinetLine, error) {
	return requestedLines(reply.Added, CabinetAddition.line)
}

type CrewCabinetLine struct {
	ID int64 `json:"id"`
	CabinetSpec
}

type CrewCabinet struct {
	CrewCabinetLine
	Checking bool `json:"checking,omitempty"`
}

type CrewCabinets struct {
	Lines       []CrewCabinet `json:"lines"`
	ConfirmedAt *time.Time    `json:"confirmedAt"`
	Version     int           `json:"version,omitempty"`
	Revising    bool          `json:"revising,omitempty"`
}

func buildsCabinets(trade string) bool {
	return slices.ContainsFunc(cabinetKinds, func(kind CabinetKind) bool { return domain.SameTrade(trade, string(kind)) })
}

func cabinetsConcerning(trade string, listed []CrewCabinetLine) func(CrewCabinetLine) bool {
	makes := func(line CrewCabinetLine) bool { return domain.SameTrade(trade, string(line.Kind)) }
	if !slices.ContainsFunc(listed, makes) {
		return func(CrewCabinetLine) bool { return true }
	}
	mayMakeAll := slices.ContainsFunc(kindsOfOneMaker, func(kind CabinetKind) bool { return domain.SameTrade(trade, string(kind)) })
	return func(line CrewCabinetLine) bool {
		return makes(line) || line.Kind == CabinetRequested || (mayMakeAll && slices.Contains(kindsOfOneMaker, line.Kind))
	}
}

func cabinetsWhere(lines []CrewCabinetLine, keep func(CrewCabinetLine) bool) []CrewCabinetLine {
	return slices.DeleteFunc(slices.Clone(lines), func(line CrewCabinetLine) bool { return !keep(line) })
}

func (s *Store) CrewCabinets(ctx context.Context, assignment CrewAssignment) (*CrewCabinets, error) {
	if !buildsCabinets(assignment.Trade) {
		return nil, nil
	}
	state, err := cabinetList.load(ctx, s.db, assignment.CaseID)
	if err != nil {
		return nil, err
	}
	revising := state.unsent() || state.awaiting()
	if state.confirmed == nil {
		if !revising {
			return nil, nil
		}
		return &CrewCabinets{Lines: []CrewCabinet{}, Revising: true}, nil
	}
	shown := &CrewCabinets{Lines: []CrewCabinet{}, ConfirmedAt: &state.confirmed.ConfirmedAt, Version: state.confirmed.Version, Revising: revising}
	if len(state.sent) == 0 {
		return shown, nil
	}
	for _, line := range state.confirmed.Lines {
		index := state.index(line.ID)
		shown.Lines = append(shown.Lines, CrewCabinet{CrewCabinetLine: CrewCabinetLine{ID: line.ID, CabinetSpec: line.CabinetSpec}, Checking: index >= 0 && state.items[index].NeedsReview})
	}
	return shown, nil
}
