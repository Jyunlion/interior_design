package store

import (
	"strconv"
	"strings"
)

type AgendaOption struct {
	ID         int64   `json:"id"`
	Spec       string  `json:"spec"`
	Note       string  `json:"note,omitempty"`
	PriceDelta *int64  `json:"priceDelta"`
	PhotoIDs   []int64 `json:"photoIds"`
	Chosen     bool    `json:"chosen,omitempty"`
	ClientBuys bool    `json:"clientBuys,omitempty"`

	settled bool
}

type materialPlace struct {
	open    []AgendaOption
	settled []AgendaOption
	chosen  *Selection
}

func (s Selection) agendaOption() AgendaOption {
	return AgendaOption{ID: s.ID, Spec: s.Spec, Note: s.Note, PriceDelta: s.PriceDelta, PhotoIDs: nonNilIDs(s.PhotoIDs), Chosen: s.Status == SelectionConfirmed, ClientBuys: s.ClientBuys,
		settled: s.PriceSettled || s.ChangeOrderStatus == ChangeOrderApproved}
}

func (sources agendaSources) materialPlaces() map[string]materialPlace {
	progress, places := selectionProgressByPlace(sources.selections), map[string]materialPlace{}
	for _, selection := range sources.selections {
		found, place := progress[selection.place()], places[selection.placeName()]
		confirmed := found.confirmed
		switch {
		case selection.Status == SelectionDraft:
			place.open = append(place.open, selection.agendaOption())
		case !found.undecided() && confirmed != nil && (selection.ID == confirmed.ID || confirmed.AnswerID != 0 && selection.AnswerID == confirmed.AnswerID):
			place.settled = append(place.settled, selection.agendaOption())
			place.chosen = confirmed
		}
		places[selection.placeName()] = place
	}
	return places
}

func (line AgendaLine) withMaterials(places map[string]materialPlace) AgendaLine {
	kind, name, _ := strings.Cut(line.Key, agendaKeySeparator)
	place := places[name]
	switch {
	case line.Kind != AgendaKind(FinalSelections):
	case len(place.open) > 0:
		line.Options = place.open
	case place.chosen != nil && kind == string(GapSelectionPrice):
		line.Options = []AgendaOption{place.chosen.agendaOption()}
	case place.chosen != nil && place.chosen.InPersonAt != nil:
		line.Options, line.InPersonAt, line.InPersonUndo = place.settled, place.chosen.InPersonAt, place.chosen.InPersonUndo
	}
	return line
}

func (line AgendaLine) chosenInPerson() string {
	if line.InPersonAt == nil {
		return ""
	}
	for _, option := range line.Options {
		if option.Chosen {
			return "選定「" + option.Spec + "」" + option.priceText()
		}
	}
	return ""
}

func (option AgendaOption) priceText() string {
	if option.PriceDelta == nil || *option.PriceDelta == 0 {
		return ""
	}
	if option.ClientBuys {
		return "，約 NT$" + groupedAmount(max(*option.PriceDelta, 0)) + "，業主自己買"
	}
	text := "，加 NT$" + groupedAmount(*option.PriceDelta)
	if *option.PriceDelta < 0 {
		text = "，減 NT$" + groupedAmount(-*option.PriceDelta)
	}
	if option.settled {
		return text
	}
	return text + "，簽了變更單才算數"
}

func groupedAmount(amount int64) string {
	digits := strconv.FormatInt(amount, 10)
	for at := len(digits) - 3; at > 0; at -= 3 {
		digits = digits[:at] + "," + digits[at:]
	}
	return digits
}

func (sources agendaSources) tokenOf(thing openThing) string {
	if !thing.gap.Sent {
		return ""
	}
	switch thing.kind {
	case FinalSelections:
		return sources.SelectionsShare.Token
	case FinalNeeds:
		return sources.NeedsShare.Token
	case FinalOutlets:
		return sources.OutletsShare.Token
	case FinalCabinets:
		return sources.CabinetsShare.Token
	case FinalLights:
		return sources.LightsShare.Token
	case FinalDoors:
		return sources.DoorsShare.Token
	case FinalAircons:
		return sources.AirconsShare.Token
	case FinalQuote:
		return sources.Quotes[0].ShareToken
	case FinalChangeOrders:
		for _, order := range sources.ChangeOrders {
			if order.ID == thing.gap.ID {
				return order.ShareToken
			}
		}
	case FinalProposal:
		for _, proposal := range sources.Proposals {
			if proposal.LatestID == thing.gap.ID {
				return proposal.ShareToken
			}
		}
	case FinalDrawings, FinalSizes:
	}
	return ""
}
