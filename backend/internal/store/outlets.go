package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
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

var outletList = clientList[Outlet, OutletLine]{
	items: "case_outlets", states: "case_outlet_lists", confirmations: "case_outlet_confirmations", share: ShareOutlets,
	columns: `id, case_id, space, kind, quantity, height_cm, purpose, note, client_note, added_by_client, needs_review, created_at`,
	scan:    scanOutlet,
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

func (outlet Outlet) noteFromClient() string {
	return outlet.ClientNote
}

func (outlet Outlet) line() OutletLine {
	return OutletLine{ID: outlet.ID, OutletSpec: outlet.OutletSpec, ClientNote: outlet.ClientNote, AddedByClient: outlet.AddedByClient}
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
	link, err := outletList.link(ctx, s, caseID)
	if err != nil {
		return OutletList{}, err
	}
	list := OutletList{ListLink: link}
	if list.Outlets, err = outletList.queryItems(ctx, s.db, `case_id = ?`, caseID); err != nil {
		return OutletList{}, err
	}
	if list.Confirmations, err = outletList.queryConfirmations(ctx, s.db, `case_id = ? ORDER BY version DESC`, caseID); err != nil {
		return OutletList{}, err
	}
	list.Awaiting = clientListState[Outlet, OutletLine]{items: list.Outlets, confirmed: latestConfirmation(list.Confirmations)}.awaiting()
	if list.Rooms, err = s.measuredRooms(ctx, caseID); err != nil {
		return OutletList{}, err
	}
	fromNeeds, err := s.distinctNames(ctx, `SELECT space FROM client_needs WHERE case_id = ? AND space <> ? ORDER BY id`, caseID, wholeHomeSpace)
	for _, space := range fromNeeds {
		if !slices.Contains(list.Rooms, space) {
			list.Rooms = append(list.Rooms, space)
		}
	}
	return list, err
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
	err := outletList.change(ctx, s, caseID, func(tx *Tx, before clientListState[Outlet, OutletLine], now string) error {
		_, err := insertOutlets(ctx, tx, caseID, before.items, input.Outlets, false, now)
		return err
	})
	return s.outletsAfter(ctx, caseID, err)
}

func insertOutlets(ctx context.Context, tx *Tx, caseID int64, existing []Outlet, specs []OutletSpec, byClient bool, now string) (int, error) {
	known := slices.Clone(existing)
	for _, spec := range specs {
		spec, err := spec.normalized()
		if err != nil {
			return 0, err
		}
		if slices.ContainsFunc(known, func(outlet Outlet) bool { return spec.samePlace(outlet.OutletSpec) }) {
			continue
		}
		if len(known) >= maxListItems {
			return 0, fmt.Errorf("%w: too many list items", ErrInvalid)
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO case_outlets (case_id, space, kind, quantity, height_cm, purpose, note, added_by_client, needs_review, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			caseID, spec.Space, spec.Kind, spec.Quantity, spec.HeightCm, spec.Purpose, spec.Note, byClient, byClient, now); err != nil {
			return 0, fmt.Errorf("insert outlet: %w", err)
		}
		known = append(known, Outlet{OutletSpec: spec})
	}
	return len(known) - len(existing), nil
}

func (s *Store) UpdateOutlet(ctx context.Context, id int64, spec OutletSpec) (OutletList, error) {
	spec, err := spec.normalized()
	if err != nil {
		return OutletList{}, err
	}
	caseID, err := outletList.changeItem(ctx, s, id, func(tx *Tx, before clientListState[Outlet, OutletLine]) error {
		if slices.ContainsFunc(before.items, func(outlet Outlet) bool { return outlet.ID != id && spec.samePlace(outlet.OutletSpec) }) {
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
	added := make([]OutletSpec, len(reply.Added))
	for i, addition := range reply.Added {
		if strings.TrimSpace(addition.Purpose) == "" {
			return fmt.Errorf("%w: outlet purpose is required", ErrInvalid)
		}
		added[i] = OutletSpec{Space: addition.Space, Kind: clientOutletKind, Quantity: 1, Purpose: addition.Purpose}
	}
	return outletList.confirm(ctx, s, caseID, by, listReply{seen: reply.Seen, notes: reply.Notes, added: len(added)}, func(tx *Tx, before []Outlet, now string) (int, error) {
		return insertOutlets(ctx, tx, caseID, before, added, true, now)
	})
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
	Lines       []CrewOutlet     `json:"lines"`
	ConfirmedAt *time.Time       `json:"confirmedAt"`
	Previous    []CrewOutletLine `json:"previous"`
	Seen        string           `json:"seen"`
}

const recordFirstOutletView = `INSERT INTO crew_outlet_views (crew_assignment_id, case_id, lines, seen_at)
	SELECT a.id, a.case_id, (SELECT json_agg(json_build_object('id', o.id, 'space', o.space, 'kind', o.kind, 'quantity', o.quantity, 'heightCm', o.height_cm, 'purpose', o.purpose, 'note', o.note) ORDER BY o.id)
		FROM case_outlets o WHERE o.case_id = a.case_id)::text, ?
	FROM opened JOIN crew_assignments a ON a.id = opened.target_id WHERE opened.kind = '` + string(ShareCrew) + `' AND ` + outletsUnseenByCrew + ` ON CONFLICT (crew_assignment_id) DO NOTHING`

const outletsUnseenByCrew = `a.trade LIKE '%` + electricalTrade + `%' AND EXISTS (SELECT 1 FROM case_outlets o WHERE o.case_id = a.case_id)
	AND NOT EXISTS (SELECT 1 FROM crew_outlet_views v WHERE v.crew_assignment_id = a.id)`

func crewOutletLines(outlets []Outlet) []CrewOutletLine {
	lines := make([]CrewOutletLine, len(outlets))
	for i, outlet := range outlets {
		lines[i] = CrewOutletLine{ID: outlet.ID, OutletSpec: outlet.OutletSpec}
	}
	return lines
}

func crewOutletsHash(lines []CrewOutletLine) string {
	var content strings.Builder
	for _, line := range lines {
		content.WriteString("\n" + OutletLine{ID: line.ID, OutletSpec: line.OutletSpec}.agreedContent())
	}
	return contentHash(content.String())
}

func (s *Store) CrewOutlets(ctx context.Context, assignment CrewAssignment) (*CrewOutlets, error) {
	if !domain.SameTrade(assignment.Trade, electricalTrade) {
		return nil, nil
	}
	state, err := outletList.load(ctx, s.db, assignment.CaseID)
	if err != nil {
		return nil, err
	}
	seen, err := s.crewOutletView(ctx, assignment.ID)
	if err != nil || len(state.items)+len(seen) == 0 {
		return nil, err
	}
	current := crewOutletLines(state.items)
	shown := &CrewOutlets{Lines: make([]CrewOutlet, len(current)), Seen: crewOutletsHash(current)}
	for i, line := range current {
		shown.Lines[i] = CrewOutlet{CrewOutletLine: line, Checking: state.items[i].NeedsReview}
	}
	if state.confirmed != nil && !state.awaiting() {
		shown.ConfirmedAt = &state.confirmed.ConfirmedAt
	}
	if seen != nil && assignment.DoneAt == nil && crewOutletsHash(seen) != shown.Seen {
		shown.Previous = seen
	}
	return shown, nil
}

func (s *Store) crewOutletView(ctx context.Context, assignmentID int64) ([]CrewOutletLine, error) {
	var raw string
	err := s.db.QueryRowContext(ctx, `SELECT lines FROM crew_outlet_views WHERE crew_assignment_id = ?`, assignmentID).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read crew outlet view: %w", err)
	}
	lines := []CrewOutletLine{}
	if err := json.Unmarshal([]byte(raw), &lines); err != nil {
		return nil, fmt.Errorf("decode crew outlet view: %w", err)
	}
	return lines, nil
}

func (s *Store) MarkCrewOutletsSeen(ctx context.Context, assignment CrewAssignment, seen string) error {
	if !domain.SameTrade(assignment.Trade, electricalTrade) {
		return ErrNotFound
	}
	return s.inTx(ctx, func(tx *Tx) error {
		var caseID int64
		if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, assignment.CaseID).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		outlets, err := outletList.queryItems(ctx, tx, `case_id = ?`, caseID)
		if err != nil {
			return err
		}
		current := crewOutletLines(outlets)
		if seen != crewOutletsHash(current) {
			return fmt.Errorf("%w: outlets changed since the crew opened them", ErrContentChanged)
		}
		lines, err := json.Marshal(current)
		if err != nil {
			return fmt.Errorf("encode crew outlet view: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO crew_outlet_views (crew_assignment_id, case_id, lines, seen_at) VALUES (?, ?, ?, ?)
			ON CONFLICT (crew_assignment_id) DO UPDATE SET lines = excluded.lines, seen_at = excluded.seen_at`, assignment.ID, caseID, string(lines), s.timestamp()); err != nil {
			return fmt.Errorf("record crew outlet view: %w", err)
		}
		return nil
	})
}
