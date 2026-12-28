package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type AgreedSelection struct {
	Item      string   `json:"item"`
	Spec      string   `json:"spec"`
	Note      string   `json:"note,omitempty"`
	PhotoIDs  []int64  `json:"photoIds"`
	Surfaces  []string `json:"surfaces,omitempty"`
	PriceOpen bool     `json:"priceOpen,omitempty"`
	PriceSent bool     `json:"priceSent,omitempty"`
	Reopened  bool     `json:"reopened,omitempty"`
	Changing  bool     `json:"changing,omitempty"`
	InPerson  bool     `json:"inPerson,omitempty"`
}

type AgreedSpace struct {
	Space      string            `json:"space"`
	Selections []AgreedSelection `json:"selections"`
	Cabinets   []CabinetLine     `json:"cabinets"`
	Outlets    []OutletLine      `json:"outlets"`
	Lights     []LightLine       `json:"lights"`
	Doors      []DoorLine        `json:"doors"`
	Aircons    []AirconLine      `json:"aircons"`
}

type AgreedSize struct {
	Name     string         `json:"name"`
	Quantity int            `json:"quantity"`
	Size     string         `json:"size"`
	Plan     ClientItemPlan `json:"plan"`
}

type AgreedDocument struct {
	Kind       FinalKind  `json:"kind"`
	Title      string     `json:"title"`
	Detail     string     `json:"detail,omitempty"`
	Version    int64      `json:"version,omitempty"`
	At         *time.Time `json:"at"`
	By         string     `json:"by"`
	DocumentID int64      `json:"documentId,omitempty"`
	Reopened   bool       `json:"reopened,omitempty"`
	Asked      bool       `json:"asked,omitempty"`
}

type AgreedDesign struct {
	Spaces    []AgreedSpace    `json:"spaces"`
	Sizes     []AgreedSize     `json:"sizes"`
	Documents []AgreedDocument `json:"documents"`
}

func (s *Store) AgreedDesign(ctx context.Context, c Case) (AgreedDesign, error) {
	found := finalSources{ClientTodoSources: &ClientTodoSources{}}
	var rooms []string
	var outlets []OutletLine
	var cabinets []CabinetLine
	var lights []LightLine
	var doors []DoorLine
	var aircons []AirconLine
	var finishes []SurfaceFinish
	err := s.Together(WithLoadedCase(ctx, c), append(s.finalReads(c.ID, &found),
		func(ctx context.Context) (err error) {
			rooms, err = s.measuredRooms(ctx, c.ID)
			return err
		},
		func(ctx context.Context) error {
			return s.newestConfirmedLines(ctx, c.ID, confirmedLines{outletList.confirmations, &outlets}, confirmedLines{cabinetList.confirmations, &cabinets},
				confirmedLines{lightList.confirmations, &lights}, confirmedLines{doorList.confirmations, &doors}, confirmedLines{airconList.confirmations, &aircons})
		},
		readOf(&finishes, c.ID, s.surfaceFinishes))...)
	if err != nil {
		return AgreedDesign{}, err
	}
	spaces, covered := newAgreedSpaces(rooms), surfacesByPlace(finishes, found.selections)
	for _, selection := range agreedSelections(found.selections) {
		space := spaces.at(selection.Location)
		space.Selections = append(space.Selections, AgreedSelection{Item: selection.Item, Spec: selection.Spec, Note: selection.Note, PhotoIDs: selection.PhotoIDs, Surfaces: covered[selection.place()],
			PriceOpen: selection.priceUnsigned(), PriceSent: selection.ChangeOrderStatus == ChangeOrderSent, Changing: selection.progress.changing() && found.SelectionsShare.SharedAt != nil, Reopened: selection.progress.hasDraft && !selection.progress.changing() && found.SelectionsShare.SharedAt != nil, InPerson: selection.InPersonAt != nil})
	}
	for _, line := range cabinets {
		space := spaces.at(line.Space)
		space.Cabinets = append(space.Cabinets, line)
	}
	for _, line := range outlets {
		space := spaces.at(line.Space)
		space.Outlets = append(space.Outlets, line)
	}
	for _, line := range lights {
		space := spaces.at(line.Space)
		space.Lights = append(space.Lights, line)
	}
	for _, line := range doors {
		space := spaces.at(line.Space)
		space.Doors = append(space.Doors, line)
	}
	for _, line := range aircons {
		space := spaces.at(line.Space)
		space.Aircons = append(space.Aircons, line)
	}
	return AgreedDesign{Spaces: spaces.filled(), Sizes: agreedSizes(found.items), Documents: found.agreedDocuments()}, nil
}

type confirmedLines struct {
	table string
	into  any
}

func (s *Store) newestConfirmedLines(ctx context.Context, caseID int64, lists ...confirmedLines) error {
	queries, args := make([]string, len(lists)), make([]any, len(lists))
	for i, list := range lists {
		queries[i], args[i] = fmt.Sprintf(`(SELECT %d, lines FROM %s WHERE case_id = ? ORDER BY version DESC LIMIT 1)`, i, list.table), caseID
	}
	return eachRow(ctx, s.db, "newest confirmed lists", strings.Join(queries, ` UNION ALL `), args, func(row rowScanner) error {
		var list int
		var lines string
		if err := row.Scan(&list, &lines); err != nil {
			return err
		}
		if err := json.Unmarshal([]byte(lines), lists[list].into); err != nil {
			return fmt.Errorf("decode list confirmation: %w", err)
		}
		return nil
	})
}

type agreedSpaces struct {
	byName map[string]*AgreedSpace
	names  []string
}

func newAgreedSpaces(rooms []string) *agreedSpaces {
	spaces := &agreedSpaces{byName: map[string]*AgreedSpace{}}
	for _, room := range rooms {
		spaces.at(room)
	}
	return spaces
}

func (spaces *agreedSpaces) at(name string) *AgreedSpace {
	name = listSpace(domain.ItemSpace(name))
	key := foldedText(name)
	if spaces.byName[key] == nil {
		spaces.byName[key] = &AgreedSpace{Space: name, Selections: []AgreedSelection{}, Cabinets: []CabinetLine{}, Outlets: []OutletLine{}, Lights: []LightLine{}, Doors: []DoorLine{}, Aircons: []AirconLine{}}
		spaces.names = append(spaces.names, key)
	}
	return spaces.byName[key]
}

func (spaces *agreedSpaces) filled() []AgreedSpace {
	filled, whole := []AgreedSpace{}, []AgreedSpace{}
	for _, key := range spaces.names {
		space := *spaces.byName[key]
		switch {
		case len(space.Selections)+len(space.Cabinets)+len(space.Outlets)+len(space.Lights)+len(space.Doors)+len(space.Aircons) == 0:
		case space.Space == wholeHomeSpace:
			whole = append(whole, space)
		default:
			filled = append(filled, space)
		}
	}
	return append(filled, whole...)
}

func agreedSizes(items []ClientItem) []AgreedSize {
	sizes := []AgreedSize{}
	for _, item := range items {
		if text := item.SizeText(); item.sizeAnswered() && text != "" {
			sizes = append(sizes, AgreedSize{Name: item.Name, Quantity: item.Quantity, Size: text, Plan: item.Size.Plan})
		}
	}
	return sizes
}

func (found finalSources) agreedDocuments() []AgreedDocument {
	documents := []AgreedDocument{}
	if quote := found.confirmedQuote(); quote != nil {
		documents = append(documents, AgreedDocument{Kind: FinalQuote, Title: "報價單", Version: quote.Version, At: quote.ConfirmedAt, By: quote.ConfirmedBy, Reopened: found.Quotes[0].Status == QuoteSent})
	}
	for _, order := range slices.Backward(found.ChangeOrders) {
		if order.Status == ChangeOrderApproved {
			documents = append(documents, AgreedDocument{Kind: FinalChangeOrders, Title: "變更單 " + order.numberedTitle(), At: order.DecidedAt, By: order.DecidedBy})
		}
	}
	for _, list := range []struct {
		kind  FinalKind
		title string
		share ListShare
	}{{FinalNeeds, "需求清單", found.NeedsShare}, {FinalOutlets, "開關插座表", found.OutletsShare}, {FinalLights, "燈具表", found.LightsShare}, {FinalCabinets, "櫃體表", found.CabinetsShare}, {FinalDoors, "室內門表", found.DoorsShare}, {FinalAircons, "冷氣配置表", found.AirconsShare}} {
		if list.share.ConfirmedAt != nil {
			documents = append(documents, AgreedDocument{Kind: list.kind, Title: list.title, Version: int64(list.share.ConfirmedVersion), At: list.share.ConfirmedAt, By: list.share.ConfirmedBy,
				Reopened: list.share.Awaiting && list.share.Token != "", Asked: list.share.Asked})
		}
	}
	for _, proposal := range found.Proposals {
		if proposal.Status == ProposalConfirmed {
			newer := found.openProposalOf(proposal.GroupID)
			documents = append(documents, AgreedDocument{Kind: FinalProposal, Title: proposal.namedTitle(), Detail: proposal.Option, Version: int64(proposal.Version), At: proposal.ConfirmedAt, By: proposal.ConfirmedBy,
				Reopened: newer != nil, Asked: newer != nil && newer.Status == ProposalAsked})
		}
	}
	return append(documents, agreedDrawings(found.documents)...)
}

func agreedDrawings(documents []CaseDocument) []AgreedDocument {
	agreed := []AgreedDocument{}
	for _, latest := range documents {
		signed := signedVersion(documents, latest.GroupID)
		if !latest.Latest || signed == nil || !signed.ClientVisible {
			continue
		}
		drawing := AgreedDocument{Kind: FinalDrawings, Title: signed.Title, Version: signed.Version, At: signed.Approval.ConfirmedAt, By: signed.Approval.ConfirmedBy, Reopened: latest.awaitingClient()}
		if signed.Latest {
			drawing.DocumentID = signed.ID
		}
		agreed = append(agreed, drawing)
	}
	return agreed
}
