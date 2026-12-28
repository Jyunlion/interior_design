package store

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type FurnishingState string

const (
	FurnishingIdea      FurnishingState = "idea"
	FurnishingUnasked   FurnishingState = "unasked"
	FurnishingChoosing  FurnishingState = "choosing"
	FurnishingAgain     FurnishingState = "again"
	FurnishingToOrder   FurnishingState = "to_order"
	FurnishingOrdered   FurnishingState = "ordered"
	FurnishingArrived   FurnishingState = "arrived"
	FurnishingCrew      FurnishingState = "crew"
	FurnishingToBuy     FurnishingState = "to_buy"
	FurnishingBought    FurnishingState = "bought"
	FurnishingDelivered FurnishingState = "delivered"
	FurnishingKept      FurnishingState = "kept"
)

type FurnishingWish struct {
	Space  string `json:"space"`
	Name   string `json:"name"`
	Budget int64  `json:"budget,omitempty"`
}

type FurnishingPrice struct {
	Min      int64 `json:"min"`
	Max      int64 `json:"max"`
	Unpriced int   `json:"unpriced,omitempty"`
}

type FurnishingOver struct {
	Spec string `json:"spec"`
	By   int64  `json:"by"`
}

type FurnishingLight struct {
	Quantity int    `json:"quantity"`
	Watts    *int   `json:"watts,omitempty"`
	Kelvin   *int   `json:"kelvin,omitempty"`
	Model    string `json:"model,omitempty"`
}

type Furnishing struct {
	Space       string           `json:"space"`
	Name        string           `json:"name"`
	State       FurnishingState  `json:"state"`
	ClientBuys  bool             `json:"clientBuys"`
	Quantity    int              `json:"quantity,omitempty"`
	PhotoID     int64            `json:"photoId,omitempty"`
	Spec        string           `json:"spec"`
	Size        string           `json:"size,omitempty"`
	Options     int              `json:"options,omitempty"`
	Price       *FurnishingPrice `json:"price"`
	Budget      int64            `json:"budget"`
	Over        []FurnishingOver `json:"overBudget,omitempty"`
	Light       *FurnishingLight `json:"light,omitempty"`
	SelectionID int64            `json:"selectionId,omitempty"`
	ItemID      int64            `json:"itemId,omitempty"`
	OrderID     int64            `json:"orderId,omitempty"`
	On          string           `json:"on,omitempty"`
	OrderBy     string           `json:"orderBy,omitempty"`
	DecideBy    string           `json:"decideBy,omitempty"`
	ExpectedOn  string           `json:"expectedOn,omitempty"`
	NeededBy    string           `json:"neededBy,omitempty"`
	Late        bool             `json:"late,omitempty"`
	Overdue     bool             `json:"overdue,omitempty"`
	Blocks      bool             `json:"blocks,omitempty"`

	curtain bool
	styles  []Selection
}

type FurnishingRoom struct {
	Name  string       `json:"name"`
	Items []Furnishing `json:"items"`
}

type FurnishingLamp struct {
	Space    string `json:"space"`
	Name     string `json:"name"`
	Quantity int    `json:"quantity"`
}

type FurnishingOther struct {
	Location     string  `json:"location"`
	Item         string  `json:"item"`
	SelectionIDs []int64 `json:"selectionIds"`
}

type FurnishingList struct {
	Rooms  []FurnishingRoom  `json:"rooms"`
	Lamps  []FurnishingLamp  `json:"lamps"`
	Others []FurnishingOther `json:"others"`
	Spaces []string          `json:"spaces"`
}

type FurnishingDays struct {
	Placement string
	Curtains  string
	Today     string
}

type FurnishingSources struct {
	Wishes     []FurnishingWish
	Rooms      []Measurement
	Selections []Selection
	Items      []ClientItem
	Orders     []MaterialOrder
	Lights     []Light

	orderBy      map[int64]string
	crewSupplied map[int64]bool
}

func (state FurnishingState) ready() bool {
	return slices.Contains([]FurnishingState{FurnishingArrived, FurnishingDelivered, FurnishingKept, FurnishingCrew}, state)
}

func (state FurnishingState) needsStyle() bool {
	return slices.Contains([]FurnishingState{FurnishingIdea, FurnishingUnasked, FurnishingChoosing, FurnishingAgain}, state)
}

func parseFurnishingPlan(encoded string) ([]FurnishingWish, error) {
	wishes := []FurnishingWish{}
	if encoded == "" {
		return wishes, nil
	}
	if err := json.Unmarshal([]byte(encoded), &wishes); err != nil {
		return nil, fmt.Errorf("decode the furnishing plan: %w", err)
	}
	return wishes, nil
}

func (s *Store) furnishingWishes(ctx context.Context, caseID int64) ([]FurnishingWish, error) {
	var encoded string
	if err := s.db.QueryRowContext(ctx, `SELECT furnishing_plan FROM cases WHERE id = ?`, caseID).Scan(&encoded); err != nil {
		return nil, notFoundIfNoRows(err)
	}
	return parseFurnishingPlan(encoded)
}

func (s *Store) furnishingOrders(ctx context.Context, caseID int64) ([]MaterialOrder, error) {
	return s.selectMaterialOrders(ctx, materialOrderColumnsWithoutClientState, `mo.case_id = ?`, caseID)
}

func (s *Store) caseLights(ctx context.Context, caseID int64) ([]Light, error) {
	lights, err := s.listLights(ctx, oneCase(caseID))
	return lights.of(caseID), err
}

func (s *Store) FurnishingSources(ctx context.Context, caseID int64) (FurnishingSources, error) {
	found := FurnishingSources{orderBy: map[int64]string{}, crewSupplied: map[int64]bool{}}
	err := s.Together(ctx,
		readOf(&found.Wishes, caseID, s.furnishingWishes),
		readOf(&found.Rooms, caseID, s.ListMeasurements),
		readOf(&found.Selections, caseID, s.ListSelections),
		readOf(&found.Items, caseID, s.CaseClientItems),
		readOf(&found.Orders, caseID, s.furnishingOrders),
		readOf(&found.Lights, caseID, s.caseLights),
		func(ctx context.Context) error {
			work, err := s.loadOrderingWork(ctx, oneCase(caseID), "")
			for _, selection := range work.Selections {
				found.orderBy[selection.ID] = work.toOrder(selection).OrderBy
				found.crewSupplied[selection.ID] = selection.CrewSupplied
			}
			return err
		})
	return found, err
}

type furnishingRooms struct {
	book     *domain.SpaceBook
	placed   map[int][]Furnishing
	whole    []Furnishing
	unplaced []Furnishing
}

const (
	wholeHomeRoom = -1
	unplacedRoom  = -2
)

func newFurnishingRooms(measured []Measurement) *furnishingRooms {
	names := make([]string, len(measured))
	for i, room := range measured {
		names[i] = room.Name
	}
	return &furnishingRooms{book: domain.NewSpaceBook(names), placed: map[int][]Furnishing{}}
}

func (rooms *furnishingRooms) of(space string) int {
	space = strings.TrimSpace(space)
	if domain.IsWholeHome(space) {
		return wholeHomeRoom
	}
	if at, found := rooms.book.Place(space); found {
		return at
	}
	if space == "" || domain.ItemSpace(space) == "" {
		return unplacedRoom
	}
	at, _ := rooms.book.Add(space)
	return at
}

func (rooms *furnishingRooms) mentionedIn(name string) int {
	if domain.IsWholeHome(name) {
		return wholeHomeRoom
	}
	if at, found := rooms.book.Mentioned(name); found {
		return at
	}
	if at, found := rooms.book.Place(name); found {
		return at
	}
	return unplacedRoom
}

func (rooms *furnishingRooms) nameOf(at int) string {
	switch at {
	case wholeHomeRoom:
		return wholeHomeSpace
	case unplacedRoom:
		return ""
	}
	return rooms.book.Name(at)
}

func (rooms *furnishingRooms) withoutRoom(name string, at int) string {
	names := []string{wholeHomeSpace}
	if at >= 0 {
		names = append(rooms.book.Names(at), rooms.book.Name(at))
	}
	for _, room := range names {
		if rest, leads := strings.CutPrefix(name, room); leads && strings.TrimSpace(rest) != "" && !strings.HasPrefix(rest, "室") {
			return strings.TrimSpace(rest)
		}
	}
	return name
}

func (rooms *furnishingRooms) add(at int, item Furnishing) {
	switch at {
	case wholeHomeRoom:
		rooms.whole = append(rooms.whole, item)
	case unplacedRoom:
		rooms.unplaced = append(rooms.unplaced, item)
	default:
		rooms.placed[at] = append(rooms.placed[at], item)
	}
}

func (rooms *furnishingRooms) in(at int) []Furnishing {
	switch at {
	case wholeHomeRoom:
		return rooms.whole
	case unplacedRoom:
		return rooms.unplaced
	}
	return rooms.placed[at]
}

func (rooms *furnishingRooms) find(at int, name string) *Furnishing {
	items := rooms.in(at)
	for i := range items {
		if foldedText(items[i].Name) == foldedText(name) {
			return &items[i]
		}
	}
	return nil
}

func (rooms *furnishingRooms) all() []FurnishingRoom {
	filled := []FurnishingRoom{}
	for at := range rooms.book.Len() {
		if len(rooms.placed[at]) > 0 {
			filled = append(filled, FurnishingRoom{Name: rooms.book.Name(at), Items: rooms.placed[at]})
		}
	}
	if len(rooms.whole) > 0 {
		filled = append(filled, FurnishingRoom{Name: wholeHomeSpace, Items: rooms.whole})
	}
	if len(rooms.unplaced) > 0 {
		filled = append(filled, FurnishingRoom{Items: rooms.unplaced})
	}
	return filled
}

func (found FurnishingSources) wishedPlaces(rooms *furnishingRooms) map[string]bool {
	wished := map[string]bool{}
	for _, wish := range found.Wishes {
		wished[rooms.key(rooms.of(wish.Space), wish.Name)] = true
	}
	return wished
}

func (rooms *furnishingRooms) key(at int, name string) string {
	return fmt.Sprint(at, " ", foldedText(name))
}

func (found FurnishingSources) list() (*furnishingRooms, []FurnishingOther) {
	rooms := newFurnishingRooms(found.Rooms)
	others := found.addSelections(rooms, found.wishedPlaces(rooms))
	found.addItems(rooms)
	found.addOrders(rooms)
	for _, wish := range found.Wishes {
		at := rooms.of(wish.Space)
		if listed := rooms.find(at, wish.Name); listed != nil {
			listed.Space, listed.Name = wish.Space, wish.Name
			if listed.Budget == 0 {
				listed.Budget = wish.Budget
			}
			continue
		}
		rooms.add(at, Furnishing{Space: wish.Space, Name: wish.Name, State: FurnishingIdea, Budget: wish.Budget})
	}
	return rooms, others
}

func (found FurnishingSources) addSelections(rooms *furnishingRooms, wished map[string]bool) []FurnishingOther {
	others, listed := []FurnishingOther{}, map[selectionPlace]bool{}
	progresses, places := selectionProgressByPlace(found.Selections), placesByID(found.Selections)
	bought := map[selectionPlace]ClientItem{}
	for _, item := range found.Items {
		if place, linked := places[item.SelectionID]; linked {
			bought[place] = item
		}
	}
	for _, selection := range found.Selections {
		place := selection.place()
		progress := progresses[place]
		if listed[place] || progress == (selectionProgress{}) || progress.confirmed == nil && !progress.undecided() {
			continue
		}
		listed[place] = true
		options := found.currentOptions(place, progress)
		at, item := rooms.of(place.location), bought[place]
		fit := domain.FurnishingFitOf(options[0].Trade, place.item)
		switch {
		case item.ID != 0 || fit == domain.FurnishingYes || wished[rooms.key(at, place.item)]:
			rooms.add(at, found.selected(options, progress, item))
		case fit == domain.FurnishingUnknown:
			other := FurnishingOther{Location: place.location, Item: place.item}
			for _, option := range options {
				other.SelectionIDs = append(other.SelectionIDs, option.ID)
			}
			others = append(others, other)
		}
	}
	return others
}

func (found FurnishingSources) currentOptions(place selectionPlace, progress selectionProgress) []Selection {
	if !progress.undecided() {
		return []Selection{*progress.confirmed}
	}
	if progress.needsNewOptions() {
		return []Selection{*progress.rejected}
	}
	options := []Selection{}
	for _, selection := range found.Selections {
		if selection.Status == SelectionDraft && selection.place() == place {
			options = append(options, selection)
		}
	}
	return options
}

func (found FurnishingSources) selected(options []Selection, progress selectionProgress, item ClientItem) Furnishing {
	first := options[0]
	row := Furnishing{Space: first.Location, Name: first.Item, Spec: first.Spec, SelectionID: first.ID, ClientBuys: first.ClientBuys, ItemID: item.ID, Budget: item.Budget,
		Price: furnishingPrice(options), curtain: domain.IsCurtain(first.Trade, first.Item), styles: options}
	for _, option := range options {
		if row.PhotoID == 0 && len(option.PhotoIDs) > 0 {
			row.PhotoID = option.PhotoIDs[0]
		}
	}
	if len(options) > 1 {
		row.Options, row.Spec = len(options), ""
	}
	if first.QuantityMilli > 0 && first.QuantityMilli%1000 == 0 {
		row.Quantity = int(first.QuantityMilli / 1000)
	}
	switch {
	case progress.needsNewOptions():
		row.State, row.styles = FurnishingAgain, nil
	case progress.undecided() && slices.ContainsFunc(options, func(option Selection) bool { return option.Unasked }):
		row.State = FurnishingUnasked
	case progress.undecided():
		row.State = FurnishingChoosing
	case found.crewSupplied[first.ID]:
		row.State = FurnishingCrew
	default:
		row.State, row.OrderBy = FurnishingToOrder, found.orderBy[first.ID]
	}
	if progress.undecided() && first.Decision != nil {
		row.DecideBy = first.Decision.By
	}
	if item.ID != 0 && (!progress.undecided() || item.Status != ClientItemPending) {
		row.boughtByClient(item)
	}
	if row.ClientBuys {
		return row
	}
	for _, order := range found.Orders {
		if order.SelectionID != nil && *order.SelectionID == first.ID && (row.OrderID == 0 || order.ArrivedOn == "") {
			row.orderedWith(order)
		}
	}
	return row
}

func furnishingPrice(options []Selection) *FurnishingPrice {
	price, priced := FurnishingPrice{}, false
	for _, option := range options {
		if option.PriceDelta == nil {
			price.Unpriced++
			continue
		}
		delta := *option.PriceDelta
		if !priced {
			price.Min, price.Max, priced = delta, delta, true
		}
		price.Min, price.Max = min(price.Min, delta), max(price.Max, delta)
	}
	if !priced {
		return nil
	}
	return &price
}

func (row *Furnishing) comparedWithBudget() {
	if row.Budget <= 0 {
		return
	}
	for _, style := range row.styles {
		if style.PriceDelta != nil && *style.PriceDelta > row.Budget {
			row.Over = append(row.Over, FurnishingOver{Spec: style.Spec, By: *style.PriceDelta - row.Budget})
		}
	}
}

func (row *Furnishing) orderedWith(order MaterialOrder) {
	row.OrderID, row.ExpectedOn, row.State, row.OrderBy = order.ID, order.ExpectedOn, FurnishingOrdered, ""
	if order.ArrivedOn != "" {
		row.State = FurnishingArrived
	}
}

func (row *Furnishing) boughtByClient(item ClientItem) {
	row.NeededBy = item.NeededBy
	row.Quantity = item.Quantity
	switch {
	case item.Size.Plan == ClientItemKeep:
		row.State = FurnishingKept
	case item.Status == ClientItemDelivered:
		row.State = FurnishingDelivered
	case item.Status == ClientItemBought:
		row.State = FurnishingBought
	default:
		row.State = FurnishingToBuy
	}
	row.sizedAs(item)
}

func (row *Furnishing) sizedAs(item ClientItem) {
	row.Size = item.SizeText()
	if row.PhotoID == 0 && len(item.Size.PhotoIDs) > 0 {
		row.PhotoID = item.Size.PhotoIDs[0]
	}
}

func (found FurnishingSources) addItems(rooms *furnishingRooms) {
	places := placesByID(found.Selections)
	for _, item := range found.Items {
		if _, linked := places[item.SelectionID]; linked {
			continue
		}
		at := rooms.mentionedIn(item.Name)
		name := rooms.withoutRoom(item.Name, at)
		if domain.FurnishingFitOf(item.Trade, name) != domain.FurnishingYes {
			continue
		}
		if same := rooms.find(at, name); same != nil && item.SizeOnly() {
			same.sizedAs(item)
			continue
		}
		row := Furnishing{Space: rooms.nameOf(at), Name: name, ClientBuys: true, ItemID: item.ID, Spec: cmp.Or(item.SpecNote, item.Size.BrandModel), Budget: item.Budget, curtain: domain.IsCurtain(item.Trade, name)}
		row.boughtByClient(item)
		rooms.add(at, row)
	}
}

func (found FurnishingSources) addOrders(rooms *furnishingRooms) {
	for _, order := range found.Orders {
		if order.SelectionID != nil {
			continue
		}
		at := rooms.mentionedIn(order.Item)
		name := rooms.withoutRoom(order.Item, at)
		if domain.FurnishingFitOf(order.Trade, name) != domain.FurnishingYes {
			continue
		}
		row := Furnishing{Space: rooms.nameOf(at), Name: name, curtain: domain.IsCurtain(order.Trade, name)}
		row.orderedWith(order)
		rooms.add(at, row)
	}
}

func (found FurnishingSources) lampsLeft(rooms *furnishingRooms) []FurnishingLamp {
	left := []FurnishingLamp{}
	for _, light := range found.Lights {
		if !domain.IsLooseLamp(light.Kind) {
			continue
		}
		at := rooms.of(light.Space)
		if listed := rooms.lampLike(at, light.Kind); listed != nil {
			listed.Light = &FurnishingLight{Quantity: light.Quantity, Watts: light.Watts, Kelvin: light.Kelvin, Model: light.Model}
			continue
		}
		left = append(left, FurnishingLamp{Space: light.Space, Name: light.Kind, Quantity: light.Quantity})
	}
	return left
}

func (rooms *furnishingRooms) lampLike(at int, kind string) *Furnishing {
	items := rooms.in(at)
	for i := range items {
		if items[i].Light == nil && strings.HasSuffix(foldedText(items[i].Name), foldedText(kind)) {
			return &items[i]
		}
	}
	return nil
}

func (days FurnishingDays) of(curtain bool) (string, domain.MoveInKind) {
	if curtain && days.Curtains != "" {
		return days.Curtains, domain.MoveInCurtainInstall
	}
	return days.Placement, domain.MoveInFurniture
}

func (row *Furnishing) plannedOn(days FurnishingDays) {
	row.On, _ = days.of(row.curtain || domain.IsCurtain("", row.Name))
	after := func(day string) bool { return row.On != "" && day > row.On }
	past := func(day string) bool { return day != "" && day < days.Today }
	switch row.State {
	case FurnishingToOrder:
		row.Overdue = past(cmp.Or(row.OrderBy, row.On))
	case FurnishingUnasked, FurnishingChoosing:
		row.Overdue = past(row.DecideBy)
	case FurnishingOrdered:
		row.Late, row.Overdue = after(row.ExpectedOn), past(row.ExpectedOn)
	case FurnishingToBuy, FurnishingBought:
		row.Late, row.Overdue = after(row.NeededBy), past(row.NeededBy)
	}
	settled := row.State.ready() || row.State == FurnishingBought || row.State == FurnishingOrdered && row.ExpectedOn != ""
	row.Blocks = !settled || row.Late || row.Overdue
}

func (found FurnishingSources) List(days FurnishingDays) FurnishingList {
	rooms, others := found.list()
	lamps := found.lampsLeft(rooms)
	list := FurnishingList{Rooms: rooms.all(), Lamps: lamps, Others: others, Spaces: []string{}}
	for i := range list.Rooms {
		for j := range list.Rooms[i].Items {
			list.Rooms[i].Items[j].plannedOn(days)
			list.Rooms[i].Items[j].comparedWithBudget()
		}
	}
	for at := range rooms.book.Len() {
		list.Spaces = append(list.Spaces, rooms.book.Name(at))
	}
	return list
}

type FurnishingCount struct {
	Total      int `json:"total"`
	Ready      int `json:"ready"`
	NeedsStyle int `json:"needsStyle"`
}

func (found FurnishingSources) count() FurnishingCount {
	rooms, _ := found.list()
	count := FurnishingCount{}
	for _, room := range rooms.all() {
		for _, item := range room.Items {
			count.Total++
			if item.State.ready() {
				count.Ready++
			}
			if item.State.needsStyle() {
				count.NeedsStyle++
			}
		}
	}
	return count
}
