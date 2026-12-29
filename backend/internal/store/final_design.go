package store

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type FinalKind string

const (
	FinalQuote        FinalKind = "quote"
	FinalChangeOrders FinalKind = "change_orders"
	FinalNeeds        FinalKind = "needs"
	FinalProposal     FinalKind = "proposal"
	FinalDrawings     FinalKind = "drawings"
	FinalSelections   FinalKind = "selections"
	FinalOutlets      FinalKind = "outlets"
	FinalCabinets     FinalKind = "cabinets"
	FinalLights       FinalKind = "lights"
	FinalDoors        FinalKind = "doors"
	FinalAircons      FinalKind = "aircons"
	FinalSizes        FinalKind = "sizes"
	FinalSurfaces     FinalKind = "surfaces"
)

var finalKinds = []FinalKind{FinalQuote, FinalChangeOrders, FinalNeeds, FinalProposal, FinalDrawings, FinalSelections, FinalOutlets, FinalLights, FinalCabinets, FinalDoors, FinalAircons, FinalSizes}

type FinalCrew struct {
	AssignmentID int64  `json:"assignmentId"`
	Trade        string `json:"trade"`
	StartsOn     string `json:"startsOn"`
}

type OpenFinalItem struct {
	ReadinessGap
	Crew *FinalCrew `json:"crew"`
}

type FinalRecord struct {
	ID      int64      `json:"id"`
	Title   string     `json:"title"`
	Detail  string     `json:"detail,omitempty"`
	Version int64      `json:"version,omitempty"`
	At      *time.Time `json:"at"`
	By      string     `json:"by"`

	InPerson bool `json:"inPerson,omitempty"`
}

type FinalGroup struct {
	Kind    FinalKind     `json:"kind"`
	Records []FinalRecord `json:"records"`
}

type UnsignedDrawing struct {
	ID    int64  `json:"id"`
	Title string `json:"title"`
}

type FinalDesign struct {
	Open     []OpenFinalItem   `json:"open"`
	Unsigned []UnsignedDrawing `json:"unsigned"`
	Settled  []FinalGroup      `json:"settled"`
	Absent   []FinalKind       `json:"absent"`

	NeedsLeft     []NeedLeft `json:"needsLeft,omitempty"`
	NeedsUnlinked int        `json:"needsUnlinked,omitempty"`
}

type unreviewedItems struct {
	needs, outlets, cabinets, lights, doors, aircons int
}

type finalSources struct {
	*ClientTodoSources
	crews       []FinalCrew
	orderTrades map[int64][]string
	unreviewed  unreviewedItems
	selections  []Selection
	documents   []CaseDocument
	items       []ClientItem
	surfaces    SurfaceSchedule

	unsentProposals []ProposalBrief
	landing         needsLanding
}

type openThing struct {
	kind     FinalKind
	gap      ReadinessGap
	concerns func(trade string) bool
}

func anyTrade(string) bool {
	return true
}

func sameTradeAs(needed string) func(string) bool {
	return func(trade string) bool { return domain.SameTrade(needed, trade) }
}

func (s *Store) finalReads(caseID int64, found *finalSources) []func(context.Context) error {
	ids, byCase := []int64{caseID}, map[int64]*ClientTodoSources{caseID: found.ClientTodoSources}
	return []func(context.Context) error{
		func(ctx context.Context) (err error) {
			found.selections, err = s.ListSelections(ctx, caseID)
			return err
		},
		func(ctx context.Context) error { return s.batchCaseShareTokens(ctx, ids, byCase) },
		func(ctx context.Context) error { return s.batchQuotes(ctx, ids, byCase) },
		func(ctx context.Context) error { return s.batchChangeOrders(ctx, ids, byCase) },
		func(ctx context.Context) (err error) {
			found.documents, err = s.queryDocuments(ctx, `case_id = ?`, caseID)
			return err
		},
		func(ctx context.Context) (err error) {
			found.items, err = s.CaseClientItems(ctx, caseID)
			return err
		},
	}
}

func (s *Store) CaseFinalDesign(ctx context.Context, caseID int64) (FinalDesign, error) {
	c, err := s.GetCase(ctx, caseID)
	if err != nil {
		return FinalDesign{}, err
	}
	found, err := s.readFinalSources(ctx, c)
	if err != nil {
		return FinalDesign{}, err
	}
	return found.finalDesign(), nil
}

func (s *Store) readFinalSources(ctx context.Context, c Case, extra ...func(context.Context) error) (finalSources, error) {
	caseID := c.ID
	found := finalSources{ClientTodoSources: &ClientTodoSources{}, orderTrades: map[int64][]string{}}
	reads := append(s.finalReads(caseID, &found),
		func(ctx context.Context) error { return s.readFinalCrews(ctx, caseID, &found.crews) },
		func(ctx context.Context) error { return s.readOpenOrderTrades(ctx, caseID, found.orderTrades) },
		func(ctx context.Context) error {
			var unsent, landing, rooms, finishes string
			err := s.db.QueryRowContext(ctx, `SELECT (SELECT COUNT(*) FROM client_needs WHERE case_id = c.id AND needs_review),
				(SELECT COUNT(*) FROM case_outlets WHERE case_id = c.id AND needs_review), (SELECT COUNT(*) FROM case_cabinets WHERE case_id = c.id AND needs_review),
				(SELECT COUNT(*) FROM case_lights WHERE case_id = c.id AND needs_review),
				(SELECT COUNT(*) FROM case_doors WHERE case_id = c.id AND needs_review),
				(SELECT COUNT(*) FROM case_aircons WHERE case_id = c.id AND needs_review),
				(SELECT COALESCE(json_agg(json_build_object('id', p.id, 'title', p.title, 'version', p.version) ORDER BY p.id), '[]') FROM design_proposals p
					WHERE p.case_id = c.id AND p.version = 1 AND p.status = ?), `+confirmedMustsLanding+`, `+measuredRoomsAsJSON+`, `+surfaceFinishesAsJSON+`
				FROM cases c WHERE c.id = ?`, ProposalDraft, caseID).Scan(&found.unreviewed.needs, &found.unreviewed.outlets, &found.unreviewed.cabinets, &found.unreviewed.lights, &found.unreviewed.doors, &found.unreviewed.aircons, &unsent, &landing, &rooms, &finishes)
			if err != nil {
				return fmt.Errorf("read what the designer has not handled: %w", err)
			}
			if err := json.Unmarshal([]byte(landing), &found.landing); err != nil {
				return fmt.Errorf("decode the needs without a landing: %w", err)
			}
			if err := errors.Join(json.Unmarshal([]byte(rooms), &found.surfaces.Rooms), json.Unmarshal([]byte(finishes), &found.surfaces.Finishes)); err != nil {
				return fmt.Errorf("decode the surface schedule: %w", err)
			}
			return json.Unmarshal([]byte(unsent), &found.unsentProposals)
		})
	err := s.Together(WithLoadedCase(ctx, c), append(reads, extra...)...)
	found.surfaces = found.surfaces.withChoicesOf(found.selections)
	return found, err
}

func (s *Store) readFinalCrews(ctx context.Context, caseID int64, crews *[]FinalCrew) error {
	err := eachRow(ctx, s.db, "crews still to work", `SELECT id, trade, CAST(`+crewEntryDayOf("a")+` AS TEXT) FROM `+siteVisits+` a
		WHERE case_id = ? AND done_at IS NULL AND ends_on >= ? ORDER BY starts_on, ends_on, id`, []any{caseID, s.today()}, func(row rowScanner) error {
		var crew FinalCrew
		err := row.Scan(&crew.AssignmentID, &crew.Trade, scanEntryDay(&crew.StartsOn))
		*crews = append(*crews, crew)
		return err
	})
	slices.SortStableFunc(*crews, func(a, b FinalCrew) int { return cmp.Compare(a.StartsOn, b.StartsOn) })
	return err
}

func (s *Store) readOpenOrderTrades(ctx context.Context, caseID int64, trades map[int64][]string) error {
	return eachRow(ctx, s.db, "trades of open change orders", `SELECT DISTINCT o.id, li.trade FROM change_orders o
		JOIN line_items li ON li.owner_kind = ? AND li.owner_id = o.id AND li.trade <> ''
		WHERE o.case_id = ? AND o.status IN (?, ?)`, []any{ownerChangeOrder, caseID, ChangeOrderDraft, ChangeOrderSent}, func(row rowScanner) error {
		var id int64
		var trade string
		err := row.Scan(&id, &trade)
		trades[id] = append(trades[id], trade)
		return err
	})
}

func (found finalSources) finalDesign() FinalDesign {
	open := append(found.openThings(), found.openSurfaces()...)
	design := FinalDesign{Open: found.byFirstCrew(open), Unsigned: unsignedDrawings(found.documents), Settled: []FinalGroup{}, Absent: []FinalKind{}, NeedsLeft: found.landing.Left, NeedsUnlinked: found.landing.Unlinked}
	settled := found.settledRecords()
	for _, kind := range finalKinds {
		isOpen := slices.ContainsFunc(open, func(thing openThing) bool { return thing.kind == kind })
		switch {
		case len(settled[kind]) > 0:
			design.Settled = append(design.Settled, FinalGroup{Kind: kind, Records: settled[kind]})
		case !isOpen && !found.listsElsewhere(kind, design.Unsigned):
			design.Absent = append(design.Absent, kind)
		}
	}
	return design
}

func (found finalSources) listsElsewhere(kind FinalKind, unsigned []UnsignedDrawing) bool {
	return (kind == FinalDrawings && len(unsigned) > 0) || (kind == FinalSelections && len(found.selections) > 0)
}

func (found finalSources) byFirstCrew(things []openThing) []OpenFinalItem {
	open := []OpenFinalItem{}
	for _, thing := range things {
		item := OpenFinalItem{ReadinessGap: thing.gap, Crew: found.firstCrew(thing)}
		if i := slices.IndexFunc(open, item.joins); i >= 0 {
			open[i].ID, open[i].Names = 0, append(open[i].Names, item.Names...)
			continue
		}
		open = append(open, item)
	}
	slices.SortStableFunc(open, func(a, b OpenFinalItem) int { return cmp.Compare(a.neededOn(), b.neededOn()) })
	return open
}

func (found finalSources) firstCrew(thing openThing) *FinalCrew {
	i := slices.IndexFunc(found.crews, func(crew FinalCrew) bool { return thing.concerns(crew.Trade) })
	if i < 0 {
		return nil
	}
	return &found.crews[i]
}

func (item OpenFinalItem) neededOn() string {
	if item.Crew == nil {
		return crewReadinessNoLimit
	}
	return item.Crew.StartsOn
}

func (item OpenFinalItem) joins(other OpenFinalItem) bool {
	return (item.ID == 0 || item.Kind == GapSelectionPrice) && item.Kind == other.Kind && item.Crew == other.Crew && len(item.Names) > 0
}

func (found finalSources) openThings() []openThing {
	return slices.Concat(found.openQuote(), found.openOrders(), found.openLists(), found.openProposals(), found.openDrawings(), found.openSelections(), found.openSizes())
}

func (found finalSources) openQuote() []openThing {
	if len(found.Quotes) == 0 || found.Quotes[0].Status == QuoteConfirmed {
		return nil
	}
	newest := found.Quotes[0]
	return []openThing{{FinalQuote, ReadinessGap{Kind: GapQuote, ID: newest.ID, Names: []string{versionedTitle("報價單", newest.Version)}, Sent: newest.Status == QuoteSent}, anyTrade}}
}

func (order ChangeOrder) stillOpen() bool {
	return order.Status == ChangeOrderSent || (order.Status == ChangeOrderDraft && !order.Parked)
}

func (order ChangeOrder) numberedTitle() string {
	return fmt.Sprintf("#%d %s", order.Number, order.Title)
}

func (found finalSources) openOrders() []openThing {
	open := []openThing{}
	for _, order := range slices.Backward(found.ChangeOrders) {
		if !order.stillOpen() {
			continue
		}
		trades := found.orderTrades[order.ID]
		open = append(open, openThing{FinalChangeOrders, ReadinessGap{Kind: GapChangeOrder, ID: order.ID, Names: []string{order.numberedTitle()}, Sent: order.Status == ChangeOrderSent},
			func(trade string) bool { return concernsTrade(trades, trade) }})
	}
	return open
}

func (found finalSources) openLists() []openThing {
	open := []openThing{}
	for _, list := range []struct {
		kind         FinalKind
		gap, review  ReadinessGapKind
		share        ListShare
		unreviewed   int
		concernsOnly func(string) bool
	}{
		{FinalNeeds, GapNeeds, GapNeedsReview, found.NeedsShare, found.unreviewed.needs, anyTrade},
		{FinalOutlets, GapOutlets, GapOutletsReview, found.OutletsShare, found.unreviewed.outlets, wiresOutlets},
		{FinalLights, GapLights, GapLightsReview, found.LightsShare, found.unreviewed.lights, installsLights},
		{FinalCabinets, GapCabinets, GapCabinetsReview, found.CabinetsShare, found.unreviewed.cabinets, buildsCabinets},
		{FinalDoors, GapDoors, GapDoorsReview, found.DoorsShare, found.unreviewed.doors, hangsDoors},
		{FinalAircons, GapAircons, GapAirconsReview, found.AirconsShare, found.unreviewed.aircons, installsAircons},
	} {
		sent := list.share.SharedAt != nil
		switch {
		case list.share.Awaiting || list.share.Unsent || list.share.Asked:
			open = append(open, openThing{list.kind, ReadinessGap{Kind: list.gap, Sent: sent && !list.share.Unsent, Edited: sent && list.share.Unsent, Asked: list.share.Asked && !list.share.Unsent,
				Undecided: list.share.Undecided, LeftOpen: list.share.LeftOpen()}, list.concernsOnly})
		case list.unreviewed > 0:
			open = append(open, openThing{list.kind, ReadinessGap{Kind: list.review, Count: list.unreviewed}, list.concernsOnly})
		case list.share.LeftOpen():
			open = append(open, openThing{list.kind, ReadinessGap{Kind: list.gap, Undecided: list.share.Undecided, LeftOpen: true}, list.concernsOnly})
		}
	}
	return open
}

func (p ProposalBrief) namedTitle() string {
	if strings.Contains(p.Title, "提案") {
		return p.Title
	}
	return "設計提案 " + p.Title
}

func (found finalSources) openProposals() []openThing {
	open := []openThing{}
	add := func(proposal ProposalBrief, id int64, sent, asked bool) {
		open = append(open, openThing{FinalProposal, ReadinessGap{Kind: GapProposal, ID: id, Names: []string{versionedTitle(proposal.namedTitle(), int64(proposal.Version))}, Sent: sent, Asked: asked}, anyTrade})
	}
	for _, proposal := range found.unsentProposals {
		add(proposal, proposal.ID, false, false)
	}
	for _, proposal := range found.Proposals {
		if proposal.AwaitsClient() || proposal.Status == ProposalAsked {
			add(proposal, proposal.LatestID, true, proposal.Status == ProposalAsked)
		}
	}
	return open
}

func (found finalSources) openProposalOf(groupID int64) *ProposalBrief {
	i := slices.IndexFunc(found.Proposals, func(proposal ProposalBrief) bool {
		return proposal.GroupID == groupID && proposal.Status != ProposalConfirmed
	})
	if i < 0 {
		return nil
	}
	return &found.Proposals[i]
}

func (found finalSources) openDrawings() []openThing {
	open := []openThing{}
	for _, document := range found.documents {
		replaced := replacesSigned(found.documents, document)
		if document.awaitingClient() || replaced {
			sent := document.awaitingClient() && document.Approval.SentAt != nil
			open = append(open, openThing{FinalDrawings, ReadinessGap{Kind: GapDrawing, ID: document.ID, Names: []string{versionedTitle(document.Title, document.Version)}, Sent: sent, Edited: replaced && !sent},
				func(trade string) bool { return concernsTrade(document.Trades, trade) }})
		}
	}
	return open
}

func replacesSigned(documents []CaseDocument, document CaseDocument) bool {
	signed := signedVersion(documents, document.GroupID)
	return document.Latest && document.Category == DocumentDrawing && signed != nil && signed.ID != document.ID
}

func (found finalSources) openSurfaces() []openThing {
	undecided := found.surfaces.undecidedForPrice()
	if undecided == 0 {
		return nil
	}
	return []openThing{{FinalSurfaces, ReadinessGap{Kind: GapSurfaces, Names: []string{"面材表"}, Undecided: undecided, LeftOpen: true}, anyTrade}}
}

func (s Selection) placeName() string {
	return strings.TrimSpace(s.Location + " " + s.Item)
}

func (found finalSources) openSelections() []openThing {
	open := []openThing{}
	places := selectionProgressByPlace(found.selections)
	listed := map[selectionPlace]bool{}
	signed := found.ConfirmedQuote()
	for _, selection := range found.selections {
		place := selection.place()
		progress := places[place]
		gap := ReadinessGap{Names: []string{selection.placeName()}}
		switch {
		case listed[place]:
			continue
		case progress.hasDraft && selection.Status == SelectionDraft:
			gap.Kind, gap.Sent = GapSelections, found.SelectionsShare.SharedAt != nil
		case progress.needsNewOptions() && selection.Status == SelectionRejected:
			gap.Kind = GapSelectionOptions
		case !progress.undecided() && progress.confirmed.ID == selection.ID && selection.ChangeOrderID == nil && selection.priceOwed() != 0 && selection.priceUnsigned():
			gap.Kind, gap.ID, gap.BeforeSigning = GapSelectionPrice, selection.ID, !signed
		default:
			continue
		}
		listed[place] = true
		open = append(open, openThing{FinalSelections, gap, sameTradeAs(selection.Trade)})
	}
	return open
}

func sizeConcerns(item ClientItem) func(string) bool {
	if item.Trade != "" {
		return sameTradeAs(item.Trade)
	}
	return func(trade string) bool { return wiresOutlets(trade) || buildsCabinets(trade) }
}

func (found finalSources) openSizes() []openThing {
	open := []openThing{}
	for _, item := range found.items {
		switch {
		case !item.NeedsSize:
		case item.SizeMissing():
			open = append(open, openThing{FinalSizes, ReadinessGap{Kind: GapSizes, Names: []string{item.Name}}, sizeConcerns(item)})
		case item.Size.Changed:
			open = append(open, openThing{FinalSizes, ReadinessGap{Kind: GapSizesChanged, Names: []string{item.Name}}, sizeConcerns(item)})
		}
	}
	return open
}

func signedVersion(documents []CaseDocument, groupID int64) *CaseDocument {
	i := slices.IndexFunc(documents, func(document CaseDocument) bool {
		return document.GroupID == groupID && document.Approval != nil && document.Approval.ConfirmedAt != nil
	})
	if i < 0 {
		return nil
	}
	return &documents[i]
}

func unsignedDrawings(documents []CaseDocument) []UnsignedDrawing {
	unsigned := []UnsignedDrawing{}
	for _, document := range documents {
		if document.Latest && document.Category == DocumentDrawing && !document.awaitingClient() && signedVersion(documents, document.GroupID) == nil {
			unsigned = append(unsigned, UnsignedDrawing{ID: document.ID, Title: versionedTitle(document.Title, document.Version)})
		}
	}
	return unsigned
}

func (found finalSources) settledRecords() map[FinalKind][]FinalRecord {
	settled := map[FinalKind][]FinalRecord{}
	if quote := found.confirmedQuote(); quote != nil && len(found.openQuote()) == 0 {
		settled[FinalQuote] = []FinalRecord{{ID: quote.ID, Title: "報價單", Version: quote.Version, At: quote.ConfirmedAt, By: quote.ConfirmedBy}}
	}
	for _, order := range slices.Backward(found.ChangeOrders) {
		if order.Status == ChangeOrderApproved {
			settled[FinalChangeOrders] = append(settled[FinalChangeOrders], FinalRecord{ID: order.ID, Title: order.numberedTitle(), At: order.DecidedAt, By: order.DecidedBy})
		}
	}
	for kind, share := range map[FinalKind]ListShare{FinalNeeds: found.NeedsShare, FinalOutlets: found.OutletsShare, FinalCabinets: found.CabinetsShare, FinalLights: found.LightsShare, FinalDoors: found.DoorsShare, FinalAircons: found.AirconsShare} {
		if share.Settled() {
			settled[kind] = []FinalRecord{{Version: int64(share.ConfirmedVersion), At: share.ConfirmedAt, By: share.ConfirmedBy}}
		}
	}
	for _, proposal := range found.Proposals {
		if proposal.Status == ProposalConfirmed && found.openProposalOf(proposal.GroupID) == nil {
			settled[FinalProposal] = append(settled[FinalProposal], FinalRecord{ID: proposal.ID, Title: proposal.namedTitle(), Detail: proposal.Option, Version: int64(proposal.Version), At: proposal.ConfirmedAt, By: proposal.ConfirmedBy})
		}
		if proposal.DecidedInPerson() {
			settled[FinalProposal] = append(settled[FinalProposal], FinalRecord{ID: proposal.ID, Title: proposal.namedTitle(), Detail: proposal.InPersonOption, Version: int64(proposal.Version), At: proposal.InPersonAt, InPerson: true})
		}
	}
	for _, document := range found.documents {
		if document.Latest && document.Approval != nil && document.Approval.ConfirmedAt != nil {
			settled[FinalDrawings] = append(settled[FinalDrawings], FinalRecord{ID: document.ID, Title: document.Title, Version: document.Version, At: document.Approval.ConfirmedAt, By: document.Approval.ConfirmedBy})
		}
	}
	for _, selection := range agreedSelections(found.selections) {
		if !selection.progress.undecided() && !selection.priceUnsigned() {
			settled[FinalSelections] = append(settled[FinalSelections], FinalRecord{ID: selection.ID, Title: selection.placeName(), Detail: selection.Spec, At: selection.ConfirmedAt, By: selection.ConfirmedBy, InPerson: selection.InPersonAt != nil})
		}
	}
	for _, item := range found.items {
		if item.sizeAnswered() && !item.Size.Changed {
			settled[FinalSizes] = append(settled[FinalSizes], FinalRecord{ID: item.ID, Title: item.Name, Detail: item.SizeText(), At: item.Size.At, By: item.Size.By})
		}
	}
	return settled
}

func (found finalSources) confirmedQuote() *Quote {
	i := slices.IndexFunc(found.Quotes, func(quote Quote) bool { return quote.Status == QuoteConfirmed })
	if i < 0 {
		return nil
	}
	return &found.Quotes[i]
}

func (item ClientItem) sizeAnswered() bool {
	return item.NeedsSize && !item.SizeMissing()
}

type agreedSelection struct {
	Selection
	progress selectionProgress
}

func agreedSelections(selections []Selection) []agreedSelection {
	agreed := []agreedSelection{}
	places := selectionProgressByPlace(selections)
	for _, selection := range selections {
		if progress := places[selection.place()]; progress.confirmed != nil && progress.confirmed.ID == selection.ID {
			agreed = append(agreed, agreedSelection{selection, progress})
		}
	}
	return agreed
}
