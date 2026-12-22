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
	maxOutletKindRunes    = 20
	maxOutletPurposeRunes = 40
	maxOutletNoteRunes    = 100
	maxOutletQuantity     = 99
	maxOutletHeightCm     = 400
	maxOutletSourceCases  = 30
	clientOutletKind      = "業主想加"
	electricalTrade       = "水電"
)

var _ clientListItem[OutletLine] = Outlet{}

var outletList = clientList[Outlet, OutletLine]{
	items: "case_outlets", states: "case_outlet_lists", confirmations: "case_outlet_confirmations", share: ShareOutlets,
	columns: `id, case_id, space, kind, quantity, height_cm, purpose, note, client_note, added_by_client, needs_review, created_at`,
	scan:    scanOutlet,
	restore: restoreOutlet,
}

type OutletSpec struct {
	Space    string `json:"space"`
	Kind     string `json:"kind"`
	Quantity int    `json:"quantity"`
	HeightCm *int   `json:"heightCm"`
	Purpose  string `json:"purpose"`
	Note     string `json:"note"`
}

type OutletsInput struct {
	Outlets []OutletSpec `json:"outlets"`
}

type Outlet struct {
	ID     int64 `json:"id"`
	CaseID int64 `json:"-"`
	OutletSpec
	ClientNote    string    `json:"clientNote"`
	AddedByClient bool      `json:"addedByClient"`
	NeedsReview   bool      `json:"needsReview"`
	CreatedAt     time.Time `json:"createdAt"`
}

type OutletLine struct {
	ID int64 `json:"id"`
	OutletSpec
	ClientNote    string `json:"clientNote"`
	AddedByClient bool   `json:"addedByClient"`
}

type OutletConfirmation = ListConfirmation[OutletLine]

type OutletList struct {
	Outlets       []Outlet             `json:"outlets"`
	Awaiting      bool                 `json:"awaiting"`
	Confirmations []OutletConfirmation `json:"confirmations"`
	Rooms         []string             `json:"rooms"`
	SentLines     []OutletLine         `json:"sentLines,omitempty"`
	ListLink
}

type ClientOutlets = clientListView[OutletLine]

type OutletSource struct {
	CaseID int64  `json:"caseId"`
	Name   string `json:"name"`
	Count  int    `json:"count"`
}

func (spec OutletSpec) normalized() (OutletSpec, error) {
	spec.Space, spec.Kind = listSpace(spec.Space), strings.TrimSpace(spec.Kind)
	spec.Purpose, spec.Note = strings.TrimSpace(spec.Purpose), strings.TrimSpace(spec.Note)
	switch {
	case spec.Kind == "":
		return spec, fmt.Errorf("%w: outlet kind is required", ErrInvalid)
	case tooLong(spec.Space, maxListSpaceRunes) || tooLong(spec.Kind, maxOutletKindRunes) || tooLong(spec.Purpose, maxOutletPurposeRunes) || tooLong(spec.Note, maxOutletNoteRunes):
		return spec, fmt.Errorf("%w: outlet text is too long", ErrInvalid)
	case spec.Quantity < 1 || spec.Quantity > maxOutletQuantity:
		return spec, fmt.Errorf("%w: outlet quantity is out of range", ErrInvalid)
	case spec.HeightCm != nil && (*spec.HeightCm < 0 || *spec.HeightCm > maxOutletHeightCm):
		return spec, fmt.Errorf("%w: outlet height is out of range", ErrInvalid)
	}
	return spec, nil
}

func (spec OutletSpec) heightText() string {
	if spec.HeightCm == nil {
		return ""
	}
	return fmt.Sprint(*spec.HeightCm)
}

func (spec OutletSpec) samePlace(other OutletSpec) bool {
	return foldedText(spec.Space) == foldedText(other.Space) && foldedText(spec.Kind) == foldedText(other.Kind) &&
		foldedText(spec.Purpose) == foldedText(other.Purpose) && spec.heightText() == other.heightText()
}

func (outlet Outlet) itemID() int64 {
	return outlet.ID
}

func (outlet Outlet) line() OutletLine {
	return OutletLine{ID: outlet.ID, OutletSpec: outlet.OutletSpec, ClientNote: outlet.ClientNote, AddedByClient: outlet.AddedByClient}
}

func (line OutletLine) lineID() int64 {
	return line.ID
}

func (line OutletLine) noteFromClient() string {
	return line.ClientNote
}

func (line OutletLine) withNote(note string) OutletLine {
	line.ClientNote = note
	return line
}

func (line OutletLine) agreedContent() string {
	return fmt.Sprintf("%d %q %q %d %q %q %q", line.ID, line.Space, line.Kind, line.Quantity, line.heightText(), line.Purpose, line.Note)
}

func (line OutletLine) shownContent() string {
	return fmt.Sprintf("%s %q", line.agreedContent(), line.ClientNote)
}

func scanOutlet(row rowScanner) (Outlet, error) {
	var outlet Outlet
	var height sql.NullInt64
	var createdAt string
	if err := row.Scan(&outlet.ID, &outlet.CaseID, &outlet.Space, &outlet.Kind, &outlet.Quantity, &height, &outlet.Purpose, &outlet.Note, &outlet.ClientNote,
		&outlet.AddedByClient, &outlet.NeedsReview, &createdAt); err != nil {
		return Outlet{}, err
	}
	if height.Valid {
		cm := int(height.Int64)
		outlet.HeightCm = &cm
	}
	outlet.CreatedAt = mustParseTime(createdAt)
	return outlet, nil
}

func (s *Store) listOutlets(ctx context.Context, scope caseScope) (byCase[Outlet], error) {
	return outletList.itemsByCase(ctx, s, scope, func(outlet Outlet) int64 { return outlet.CaseID })
}

func (s *Store) listOutletConfirmations(ctx context.Context, scope caseScope) (byCase[OutletConfirmation], error) {
	return outletList.confirmationsByCase(ctx, s, scope)
}

func (s *Store) CaseOutlets(ctx context.Context, caseID int64) (OutletList, error) {
	var list OutletList
	var fromNeeds []string
	var state clientListState[Outlet, OutletLine]
	err := s.Together(ctx, append(outletList.reads(s, caseID, &list.ListLink, &list.Outlets, &list.Confirmations, &state),
		func(ctx context.Context) (err error) {
			list.Rooms, err = s.measuredRooms(ctx, caseID)
			return err
		},
		func(ctx context.Context) (err error) {
			fromNeeds, err = s.distinctNames(ctx, `SELECT space FROM client_needs WHERE case_id = ? AND space <> ? ORDER BY id`, caseID, wholeHomeSpace)
			return err
		})...)
	if err != nil {
		return OutletList{}, err
	}
	state.items, state.confirmed = list.Outlets, latestConfirmation(list.Confirmations)
	list.Awaiting, list.SentLines = state.designerView()
	for _, space := range fromNeeds {
		if !slices.Contains(list.Rooms, space) {
			list.Rooms = append(list.Rooms, space)
		}
	}
	return list, nil
}

func (s *Store) OutletSources(ctx context.Context, caseID int64) ([]OutletSource, error) {
	sources := []OutletSource{}
	err := eachRow(ctx, s.db, "outlet sources", `SELECT c.id, c.name, COUNT(*) FROM case_outlets o JOIN cases c ON c.id = o.case_id
		WHERE c.id <> ? GROUP BY c.id, c.name ORDER BY MAX(o.id) DESC LIMIT ?`, []any{caseID, maxOutletSourceCases}, func(row rowScanner) error {
		var source OutletSource
		err := row.Scan(&source.CaseID, &source.Name, &source.Count)
		sources = append(sources, source)
		return err
	})
	return sources, err
}

func (s *Store) ClientOutlets(ctx context.Context, caseID int64) (ClientOutlets, error) {
	state, err := outletList.load(ctx, s.db, caseID)
	return state.clientView(), err
}

func (s *Store) PreviewOutlets(ctx context.Context, caseID int64) (ClientOutlets, error) {
	state, err := outletList.load(ctx, s.db, caseID)
	return state.preview(), err
}

func (s *Store) outletsAfter(ctx context.Context, caseID int64, err error) (OutletList, error) {
	if err != nil {
		return OutletList{}, err
	}
	return s.CaseOutlets(ctx, caseID)
}

func (s *Store) AddOutlets(ctx context.Context, caseID int64, input OutletsInput) (OutletList, error) {
	if len(input.Outlets) == 0 {
		return OutletList{}, fmt.Errorf("%w: add at least one list item", ErrInvalid)
	}
	err := outletList.change(ctx, s, caseID, func(tx *Tx, state *clientListState[Outlet, OutletLine], now string) error {
		return insertOutlets(ctx, tx, caseID, state.items, input.Outlets, now)
	})
	return s.outletsAfter(ctx, caseID, err)
}

func insertOutlets(ctx context.Context, tx *Tx, caseID int64, existing []Outlet, specs []OutletSpec, now string) error {
	known := slices.Clone(existing)
	for _, spec := range specs {
		spec, err := spec.normalized()
		if err != nil {
			return err
		}
		if slices.ContainsFunc(known, func(outlet Outlet) bool { return spec.samePlace(outlet.OutletSpec) }) {
			continue
		}
		if _, err := insertOutlet(ctx, tx, caseID, len(known), spec, false, now); err != nil {
			return err
		}
		known = append(known, Outlet{OutletSpec: spec})
	}
	return nil
}

func insertOutlet(ctx context.Context, tx *Tx, caseID int64, listed int, spec OutletSpec, byClient bool, now string) (int64, error) {
	if listed >= maxListItems {
		return 0, fmt.Errorf("%w: too many list items", ErrInvalid)
	}
	var id int64
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO case_outlets (case_id, space, kind, quantity, height_cm, purpose, note, added_by_client, needs_review, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		caseID, spec.Space, spec.Kind, spec.Quantity, spec.HeightCm, spec.Purpose, spec.Note, byClient, byClient, now).Scan(&id); err != nil {
		return 0, fmt.Errorf("insert outlet: %w", err)
	}
	return id, nil
}

func restoreOutlet(ctx context.Context, tx *Tx, caseID int64, line OutletLine, now string) error {
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO case_outlets (id, case_id, space, kind, quantity, height_cm, purpose, note, client_note, added_by_client, needs_review, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?)`,
		line.ID, caseID, line.Space, line.Kind, line.Quantity, line.HeightCm, line.Purpose, line.Note, line.ClientNote, line.AddedByClient, now); err != nil {
		return fmt.Errorf("restore outlet: %w", err)
	}
	return nil
}

func (s *Store) UpdateOutlet(ctx context.Context, id int64, spec OutletSpec) (OutletList, error) {
	spec, err := spec.normalized()
	if err != nil {
		return OutletList{}, err
	}
	caseID, err := outletList.changeItem(ctx, s, id, func(tx *Tx, state *clientListState[Outlet, OutletLine]) error {
		if slices.ContainsFunc(state.items, func(outlet Outlet) bool { return outlet.ID != id && spec.samePlace(outlet.OutletSpec) }) {
			return fmt.Errorf("%w: this space already lists the same outlet", ErrInvalid)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE case_outlets SET space = ?, kind = ?, quantity = ?, height_cm = ?, purpose = ?, note = ?, needs_review = FALSE WHERE id = ?`,
			spec.Space, spec.Kind, spec.Quantity, spec.HeightCm, spec.Purpose, spec.Note, id); err != nil {
			return fmt.Errorf("update outlet: %w", err)
		}
		return nil
	})
	return s.outletsAfter(ctx, caseID, err)
}

func (s *Store) DeleteOutlet(ctx context.Context, id int64) (OutletList, error) {
	caseID, err := outletList.deleteItem(ctx, s, id)
	return s.outletsAfter(ctx, caseID, err)
}

func (s *Store) MarkOutletsReviewed(ctx context.Context, caseID int64) (OutletList, error) {
	return s.outletsAfter(ctx, caseID, outletList.markReviewed(ctx, s, caseID))
}

func (s *Store) ShareOutlets(ctx context.Context, caseID int64) (OutletList, error) {
	return s.outletsAfter(ctx, caseID, outletList.shareWithClient(ctx, s, caseID))
}

func (s *Store) RecordOutletsReminder(ctx context.Context, caseID int64) (OutletList, error) {
	return s.outletsAfter(ctx, caseID, outletList.recordReminder(ctx, s, caseID))
}

type OutletAddition struct {
	Space   string `json:"space"`
	Purpose string `json:"purpose"`
}

type OutletsReply struct {
	Seen  string           `json:"seen"`
	Notes []ListNoteInput  `json:"notes"`
	Added []OutletAddition `json:"added"`
}

func (s *Store) ConfirmOutlets(ctx context.Context, caseID int64, by Requester, reply OutletsReply) error {
	add := func(tx *Tx, state *clientListState[Outlet, OutletLine], now string) (int, error) {
		return addRequestedOutlets(ctx, tx, caseID, state, reply.Added, now)
	}
	return outletList.confirm(ctx, s, caseID, by, listReply{seen: reply.Seen, notes: reply.Notes, added: len(reply.Added)}, add)
}

func addRequestedOutlets(ctx context.Context, tx *Tx, caseID int64, state *clientListState[Outlet, OutletLine], additions []OutletAddition, now string) (int, error) {
	before := len(state.sent)
	for _, addition := range additions {
		if strings.TrimSpace(addition.Purpose) == "" {
			return 0, fmt.Errorf("%w: outlet purpose is required", ErrInvalid)
		}
		spec, err := OutletSpec{Space: addition.Space, Kind: clientOutletKind, Quantity: 1, Purpose: addition.Purpose}.normalized()
		if err != nil {
			return 0, err
		}
		if slices.ContainsFunc(state.sent, func(line OutletLine) bool { return spec.samePlace(line.OutletSpec) }) {
			continue
		}
		line := OutletLine{OutletSpec: spec, AddedByClient: true}
		if index := slices.IndexFunc(state.items, func(outlet Outlet) bool { return spec.samePlace(outlet.OutletSpec) }); index >= 0 {
			line.ID, line.AddedByClient = state.items[index].ID, state.items[index].AddedByClient
			err = outletList.flagForReview(ctx, tx, line.ID)
		} else {
			line.ID, err = insertOutlet(ctx, tx, caseID, max(len(state.items), len(state.sent)), spec, true, now)
		}
		if err != nil {
			return 0, err
		}
		state.sent = append(state.sent, line)
	}
	return len(state.sent) - before, nil
}

type CrewOutletLine struct {
	ID int64 `json:"id"`
	OutletSpec
}

type CrewOutlet struct {
	CrewOutletLine
	Checking bool `json:"checking,omitempty"`
}

type CrewOutlets struct {
	Lines       []CrewOutlet `json:"lines"`
	ConfirmedAt *time.Time   `json:"confirmedAt"`
	Revising    bool         `json:"revising,omitempty"`
}

func (s *Store) CrewOutlets(ctx context.Context, assignment CrewAssignment) (*CrewOutlets, error) {
	if !domain.SameTrade(assignment.Trade, electricalTrade) {
		return nil, nil
	}
	state, err := outletList.load(ctx, s.db, assignment.CaseID)
	if err != nil {
		return nil, err
	}
	lines := state.shown()
	revising := state.everSent && state.unsent()
	emptied := assignment.crewUpdate != nil && assignment.crewUpdate.Outlets != nil
	if len(lines) == 0 && !emptied && !revising {
		return nil, nil
	}
	shown := &CrewOutlets{Lines: make([]CrewOutlet, len(lines)), Revising: revising}
	for i, line := range lines {
		index := state.index(line.ID)
		shown.Lines[i] = CrewOutlet{CrewOutletLine: CrewOutletLine{ID: line.ID, OutletSpec: line.OutletSpec}, Checking: index >= 0 && state.items[index].NeedsReview}
	}
	if state.confirmed != nil && !revising && !state.awaiting() {
		shown.ConfirmedAt = &state.confirmed.ConfirmedAt
	}
	return shown, nil
}
