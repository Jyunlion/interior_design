package store

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxSelectionOrders  = 200
	maxMaterialLeadDays = 365
)

type SelectionOrderInput struct {
	SelectionID int64  `json:"selectionId"`
	Vendor      string `json:"vendor"`
	Note        string `json:"note"`
}

type SelectionOrdersInput struct {
	Orders       []SelectionOrderInput `json:"orders"`
	CrewSupplied []int64               `json:"crewSupplied"`
}

type SelectionCrewSuppliedInput struct {
	SelectionIDs []int64 `json:"selectionIds"`
	Supplied     bool    `json:"supplied"`
}

type SelectionLeadDaysInput struct {
	LeadDays int    `json:"leadDays"`
	Vendor   string `json:"vendor"`
}

type SelectionToOrder struct {
	SelectionID  int64  `json:"selectionId"`
	Location     string `json:"location"`
	Item         string `json:"item"`
	Spec         string `json:"spec"`
	Trade        string `json:"trade"`
	Vendor       string `json:"vendor"`
	LeadDays     int    `json:"leadDays"`
	InStock      bool   `json:"inStock"`
	CrewStartsOn string `json:"crewStartsOn"`
	OrderBy      string `json:"orderBy"`

	Placement domain.MoveInKind `json:"placement,omitempty"`

	PriceUnsigned  bool   `json:"priceUnsigned"`
	PreviouslyItem string `json:"previouslyItem"`
	Changing       bool   `json:"changing"`
}

type SelectionOrders struct {
	ToOrder      []SelectionToOrder `json:"toOrder"`
	CrewSupplied []SelectionToOrder `json:"crewSupplied"`
}

type DueSelectionOrder struct {
	Name         string `json:"name"`
	Trade        string `json:"trade"`
	CrewStartsOn string `json:"crewStartsOn"`
	OrderBy      string `json:"orderBy"`

	Placement domain.MoveInKind `json:"placement,omitempty"`
}

type unorderedSelection struct {
	ID             int64  `json:"id"`
	CaseID         int64  `json:"caseId"`
	Location       string `json:"location"`
	Item           string `json:"item"`
	Spec           string `json:"spec"`
	Trade          string `json:"trade"`
	LeadDays       *int   `json:"leadDays"`
	PriceUnsigned  bool   `json:"priceUnsigned"`
	CrewSupplied   bool   `json:"crewSupplied"`
	PreviouslyItem string `json:"previouslyItem"`
	Changing       bool   `json:"changing"`
	SeenVendor     string `json:"seenVendor"`

	clientBuys bool
}

type unorderedMaterial struct {
	Name     string `json:"name"`
	Spec     string `json:"spec"`
	Trade    string `json:"trade"`
	Vendor   string `json:"vendor"`
	LeadDays int    `json:"leadDays"`

	text domain.MaterialText
}

func (m *unorderedMaterial) UnmarshalJSON(raw []byte) error {
	type plain unorderedMaterial
	if err := json.Unmarshal(raw, (*plain)(m)); err != nil {
		return err
	}
	m.text = domain.NewMaterialText(m.Name, m.Spec)
	return nil
}

type caseCrewStart struct {
	CaseID int64 `json:"caseId"`
	openCrewStart
}

type orderingWork struct {
	OpenOrders []MaterialOrder      `json:"openOrders"`
	Selections []unorderedSelection `json:"selections"`
	Starts     []caseCrewStart      `json:"starts"`
	Materials  []unorderedMaterial  `json:"materials"`
	Placements []casePlacement      `json:"placements"`
}

func samePlace(selection, compared string) string {
	return strings.NewReplacer("@", selection, "#", compared).Replace(`@.case_id = #.case_id AND left(@.item, 40) = left(#.item, 40) AND @.location = #.location AND @.item = #.item`)
}

var selectionSamePlace = samePlace("other", "s")

var wholePlaceOfSelection = `(SELECT bool_or(newer.crew_supplied_at IS NOT NULL) AS crew_supplied, bool_or(newer.status = '` + string(SelectionDraft) + `') AS changing,
	COALESCE(bool_or(` + newerAnswersLater + `), FALSE) AS answered_later
	FROM material_selections newer WHERE ` + samePlace("newer", "s") + `)`

const awaitingCrews = ` AND c.accepted_at IS NULL AND NOT place.crew_supplied AND NOT place.changing`

const libraryLeadTimes = `(SELECT json_agg(json_build_object('name', m.name, 'spec', m.spec, 'trade', m.trade,
			'vendor', m.vendor, 'leadDays', m.lead_days) ORDER BY m.updated_at DESC, m.id DESC) FROM materials m)`

var unorderedSelections = `unordered AS (
	SELECT s.id, s.case_id, s.location, s.item, s.spec, s.trade, s.lead_days, s.seen_vendor,
		` + coveredPriceUnsignedOf("s") + ` OR (s.price_delta IS NOT NULL AND s.price_delta <> ` + coveredPriceOf("s") + ` AND s.price_settled_at IS NULL
			AND NOT EXISTS (SELECT 1 FROM change_orders o WHERE o.id = s.change_order_id AND o.status = '` + string(ChangeOrderApproved) + `')) AS price_unsigned,
		place.crew_supplied, place.changing,
		COALESCE((SELECT mo.item FROM material_orders mo JOIN material_selections other ON other.id = mo.selection_id
			WHERE ` + selectionSamePlace + ` ORDER BY mo.id DESC LIMIT 1), '') AS previously_item
	FROM material_selections s JOIN cases c ON c.id = s.case_id CROSS JOIN LATERAL ` + wholePlaceOfSelection + ` place
	WHERE s.status = '` + string(SelectionConfirmed) + `' AND c.archived_at IS NULL AND NOT place.answered_later AND NOT ` + clientBuysOf("s") + `
		AND NOT EXISTS (SELECT 1 FROM material_orders mo WHERE mo.selection_id = s.id) AND %s)`

const unorderedSelectionsJSON = `(SELECT json_agg(json_build_object('id', u.id, 'caseId', u.case_id, 'location', u.location, 'item', u.item, 'spec', u.spec, 'trade', u.trade, 'leadDays', u.lead_days,
			'priceUnsigned', u.price_unsigned, 'crewSupplied', u.crew_supplied, 'previouslyItem', u.previously_item, 'changing', u.changing, 'seenVendor', u.seen_vendor) ORDER BY u.id) FROM unordered u)`

var orderingWorkQuery = `WITH open_orders AS (
	SELECT mo.id, mo.case_id, mo.item, mo.vendor, mo.trade, mo.expected_on FROM material_orders mo
	WHERE mo.arrived_on = '' AND (mo.expected_on <> '' OR mo.trade <> '') AND %s
), ` + unorderedSelections + `
	SELECT CAST(json_build_object(
		'openOrders', (SELECT json_agg(json_build_object('id', oo.id, 'caseId', oo.case_id, 'item', oo.item, 'vendor', oo.vendor, 'trade', oo.trade, 'expectedOn', oo.expected_on)
			ORDER BY oo.expected_on = '', oo.expected_on, oo.id) FROM open_orders oo),
		'selections', ` + unorderedSelectionsJSON + `,
		'starts', (SELECT json_agg(json_build_object('caseId', ka.case_id, 'trade', ka.trade, 'startsOn', ` + crewEntryDayOf("ka") + `))
			FROM ` + siteVisits + ` ka WHERE ka.done_at IS NULL AND ka.case_id IN (SELECT case_id FROM unordered UNION SELECT case_id FROM open_orders)),
		'placements', (SELECT json_agg(` + placementOf("placed") + `) FROM cases placed WHERE placed.id IN (SELECT case_id FROM unordered)),
		'materials', CASE WHEN EXISTS (SELECT 1 FROM unordered) THEN ` + libraryLeadTimes + ` END) AS TEXT)`

func (s *Store) loadOrderingWork(ctx context.Context, scope caseScope, extra string) (orderingWork, error) {
	ordersWhere, orderArgs := scope.filter("mo.case_id")
	selectionsWhere, selectionArgs := scope.filter("s.case_id")
	var raw string
	err := s.db.QueryRowContext(ctx, fmt.Sprintf(orderingWorkQuery, ordersWhere, selectionsWhere+extra), slices.Concat(orderArgs, selectionArgs)...).Scan(&raw)
	if err != nil {
		return orderingWork{}, fmt.Errorf("load material ordering work: %w", err)
	}
	var work orderingWork
	if err := json.Unmarshal([]byte(raw), &work); err != nil {
		return orderingWork{}, fmt.Errorf("decode material ordering work: %w", err)
	}
	today := s.today()
	for i := range work.OpenOrders {
		order := &work.OpenOrders[i]
		order.CrewStartsOn = work.firstStart(order.CaseID, order.Trade)
		order.Warnings = domain.MaterialOrderWarnings(order.ExpectedOn, order.ArrivedOn, order.CrewStartsOn, today)
	}
	return work, nil
}

func (s *Store) selectionsNobodyOrdered(ctx context.Context, scope caseScope) ([]unorderedSelection, error) {
	where, args := scope.filter("s.case_id")
	var raw sql.NullString
	err := s.db.QueryRowContext(ctx, `WITH `+fmt.Sprintf(unorderedSelections, where+awaitingCrews)+` SELECT CAST(`+unorderedSelectionsJSON+` AS TEXT)`, args...).Scan(&raw)
	if err != nil || !raw.Valid {
		return nil, err
	}
	var selections []unorderedSelection
	if err := json.Unmarshal([]byte(raw.String), &selections); err != nil {
		return nil, fmt.Errorf("decode selections to order: %w", err)
	}
	return selections, nil
}

func (work orderingWork) firstStart(caseID int64, trade string) string {
	starts := []openCrewStart{}
	for _, start := range work.Starts {
		if start.CaseID == caseID {
			starts = append(starts, start.openCrewStart)
		}
	}
	return firstStartOf(starts, trade)
}

func (work orderingWork) toOrder(selection unorderedSelection) SelectionToOrder {
	order := SelectionToOrder{SelectionID: selection.ID, Location: selection.Location, Item: selection.Item, Spec: selection.Spec, Trade: selection.Trade,
		PriceUnsigned: selection.PriceUnsigned, PreviouslyItem: selection.PreviouslyItem, Changing: selection.Changing}
	chosen := selectedMaterialText(selection.Item, selection.Spec)
	if i := slices.IndexFunc(work.Materials, func(m unorderedMaterial) bool { return m.text.SameAs(chosen) }); i >= 0 {
		material := work.Materials[i]
		order.Vendor, order.LeadDays = material.Vendor, material.LeadDays
		if order.Trade == "" {
			order.Trade = material.Trade
		}
	}
	order.Vendor = cmp.Or(order.Vendor, selection.SeenVendor)
	if order.LeadDays == 0 && selection.LeadDays != nil {
		order.LeadDays, order.InStock = *selection.LeadDays, *selection.LeadDays == 0
	}
	order.CrewStartsOn = work.firstStart(selection.CaseID, order.Trade)
	if order.CrewStartsOn == "" {
		order.CrewStartsOn, order.Placement = work.placedOn(selection, order.Trade)
	}
	order.OrderBy = domain.LatestOrderDay(order.CrewStartsOn, order.LeadDays)
	if order.InStock {
		order.OrderBy = order.CrewStartsOn
	}
	return order
}

func materialOfSelection(name, spec, item, itemSpec string) bool {
	return domain.NewMaterialText(name, spec).SameAs(selectedMaterialText(item, itemSpec))
}

func selectedMaterialText(item, spec string) domain.MaterialText {
	if spec == sameAsProposalPhoto || spec == specOnTag {
		spec = ""
	}
	return domain.NewMaterialText(item, spec)
}

func sortByOrderDay(orders []SelectionToOrder) {
	sort.SliceStable(orders, func(i, j int) bool {
		a, b := orders[i], orders[j]
		if a.OrderBy != b.OrderBy {
			return earlierDay(a.OrderBy, b.OrderBy)
		}
		return a.CrewStartsOn != b.CrewStartsOn && earlierDay(a.CrewStartsOn, b.CrewStartsOn)
	})
}

func earlierDay(a, b string) bool {
	return a != "" && (b == "" || a < b)
}

func (s *Store) SelectionOrders(ctx context.Context, caseID int64) (SelectionOrders, error) {
	if _, err := s.GetCase(ctx, caseID); err != nil {
		return SelectionOrders{}, err
	}
	work, err := s.loadOrderingWork(ctx, oneCase(caseID), "")
	if err != nil {
		return SelectionOrders{}, err
	}
	orders := SelectionOrders{ToOrder: []SelectionToOrder{}, CrewSupplied: []SelectionToOrder{}}
	for _, selection := range work.Selections {
		if selection.CrewSupplied {
			orders.CrewSupplied = append(orders.CrewSupplied, work.toOrder(selection))
		} else {
			orders.ToOrder = append(orders.ToOrder, work.toOrder(selection))
		}
	}
	sortByOrderDay(orders.ToOrder)
	return orders, nil
}

func (s *Store) withOrderingWork(ctx context.Context, scope caseScope, cases []CaseWithSummary) (byCase[MaterialOrder], error) {
	work, err := s.loadOrderingWork(ctx, scope, awaitingCrews)
	if err != nil {
		return nil, err
	}
	work.addTo(cases, s.today())
	return groupByCase(work.OpenOrders, func(order MaterialOrder) int64 { return order.CaseID }), nil
}

func (work orderingWork) addTo(cases []CaseWithSummary, today string) {
	addMaterialOrderWarnings(cases, work.OpenOrders, today)
	work.addSelectionsToOrder(cases, today)
}

func (work orderingWork) addSelectionsToOrder(cases []CaseWithSummary, today string) {
	toOrder := byCase[SelectionToOrder]{}
	for _, selection := range work.Selections {
		toOrder.add(selection.CaseID, work.toOrder(selection))
	}
	for i := range cases {
		orders, summary := toOrder[cases[i].ID], &cases[i].Summary
		sortByOrderDay(orders)
		for _, order := range orders {
			named := DueSelectionOrder{Name: strings.TrimSpace(order.Location + " " + order.Item), Trade: order.Trade, CrewStartsOn: order.CrewStartsOn, OrderBy: order.OrderBy, Placement: order.Placement}
			summary.OrdersLeft = append(summary.OrdersLeft, named)
			if domain.OrderDue(order.CrewStartsOn, order.OrderBy, today) {
				summary.SelectionsToOrder = append(summary.SelectionsToOrder, named)
			}
		}
	}
}

func (work orderingWork) hasOpenVisit(caseID int64) bool {
	return slices.ContainsFunc(work.Starts, func(start caseCrewStart) bool { return start.CaseID == caseID })
}

func (s *Store) CreateSelectionOrders(ctx context.Context, caseID int64, input SelectionOrdersInput) ([]MaterialOrder, error) {
	if len(input.Orders)+len(input.CrewSupplied) == 0 {
		return nil, fmt.Errorf("%w: choose at least one selection to order", ErrInvalid)
	}
	if len(input.Orders)+len(input.CrewSupplied) > maxSelectionOrders {
		return nil, fmt.Errorf("%w: too many selections to order at once", ErrInvalid)
	}
	var orderIDs []int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		selections, err := lockSelections(ctx, tx, caseID)
		if err != nil {
			return err
		}
		ordered, err := ordersOfSelections(ctx, tx, caseID)
		if err != nil {
			return err
		}
		materials, err := queryMaterials(ctx, tx, `TRUE`)
		if err != nil {
			return err
		}
		places := selectionProgressByPlace(selections)
		orderedPlaces := []int64{}
		for _, order := range input.Orders {
			if existing, found := ordered[order.SelectionID]; found {
				orderIDs = append(orderIDs, existing)
				continue
			}
			selection, err := orderableSelection(selections, places, order.SelectionID)
			if err != nil {
				return err
			}
			id, err := s.insertSelectionOrder(ctx, tx, selection, materials, order)
			if err != nil {
				return err
			}
			ordered[selection.ID] = id
			orderIDs = append(orderIDs, id)
			orderedPlaces = append(orderedPlaces, selection.ID)
		}
		for _, id := range input.CrewSupplied {
			if _, err := orderableSelection(selections, places, id); err != nil {
				return err
			}
		}
		if err := s.markCrewSupplied(ctx, tx, caseID, orderedPlaces, false); err != nil {
			return err
		}
		if err := s.markCrewSupplied(ctx, tx, caseID, input.CrewSupplied, true); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return nil, err
	}
	return s.queryMaterialOrders(ctx, `mo.id = ANY(?)`, nonNilIDs(orderIDs))
}

func ordersOfSelections(ctx context.Context, tx *Tx, caseID int64) (map[int64]int64, error) {
	ordered := map[int64]int64{}
	err := eachRow(ctx, tx, "orders of selections", `SELECT selection_id, MAX(id) FROM material_orders WHERE case_id = ? AND selection_id IS NOT NULL GROUP BY selection_id`,
		[]any{caseID}, func(row rowScanner) error {
			var selectionID, orderID int64
			if err := row.Scan(&selectionID, &orderID); err != nil {
				return err
			}
			ordered[selectionID] = orderID
			return nil
		})
	return ordered, err
}

func orderableSelection(selections []Selection, places map[selectionPlace]selectionProgress, id int64) (Selection, error) {
	i := slices.IndexFunc(selections, func(selection Selection) bool { return selection.ID == id })
	if i < 0 {
		return Selection{}, ErrNotFound
	}
	progress := places[selections[i].place()]
	if progress.undecided() || progress.confirmed == nil || progress.confirmed.ID != id {
		return Selection{}, fmt.Errorf("%w: only the selection the client last confirmed can be ordered", ErrWrongState)
	}
	if selections[i].ClientBuys {
		return Selection{}, fmt.Errorf("%w: the client buys this selection", ErrWrongState)
	}
	return selections[i], nil
}

func (s *Store) insertSelectionOrder(ctx context.Context, tx *Tx, selection Selection, materials []Material, order SelectionOrderInput) (int64, error) {
	trade := selection.Trade
	if trade == "" {
		if i := slices.IndexFunc(materials, func(m Material) bool { return materialOfSelection(m.Name, m.Spec, selection.Item, selection.Spec) }); i >= 0 {
			trade = materials[i].Trade
		}
	}
	input, err := MaterialOrderInput{Item: truncateRunes(strings.Join(strings.Fields(selection.Item+" "+selection.Spec), " "), maxMaterialOrderItemRunes-1),
		Vendor: order.Vendor, Note: order.Note, Trade: truncateRunes(trade, maxMaterialOrderTradeRunes-1), SelectionID: &selection.ID}.normalized(s.today())
	if err != nil {
		return 0, err
	}
	ids, err := insertMaterialOrders(ctx, tx, selection.CaseID, []MaterialOrderInput{input}, s.timestamp())
	if err != nil {
		return 0, err
	}
	return ids[0], nil
}

func (s *Store) SetSelectionsCrewSupplied(ctx context.Context, caseID int64, input SelectionCrewSuppliedInput) error {
	return s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		if err := s.markCrewSupplied(ctx, tx, caseID, input.SelectionIDs, input.Supplied); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func (s *Store) markCrewSupplied(ctx context.Context, tx *Tx, caseID int64, selectionIDs []int64, supplied bool) error {
	if len(selectionIDs) == 0 {
		return nil
	}
	tx.later(`UPDATE material_selections s SET crew_supplied_at = ? WHERE s.case_id = ? AND EXISTS (SELECT 1 FROM material_selections other
			WHERE `+selectionSamePlace+` AND other.id = ANY(?))`,
		sql.NullString{String: s.timestamp(), Valid: supplied}, caseID, selectionIDs)
	return nil
}

func (s *Store) SetSelectionLeadDays(ctx context.Context, selectionID int64, input SelectionLeadDaysInput) (Material, error) {
	if input.LeadDays < 1 || input.LeadDays > maxMaterialLeadDays {
		return Material{}, fmt.Errorf("%w: material lead days are out of range", ErrInvalid)
	}
	vendor := strings.TrimSpace(input.Vendor)
	if utf8.RuneCountInString(vendor) > maxMaterialVendorRunes {
		return Material{}, fmt.Errorf("%w: material text is too long", ErrInvalid)
	}
	selection, err := s.GetSelection(ctx, selectionID)
	if err != nil {
		return Material{}, err
	}
	materials, err := queryMaterials(ctx, s.db, `TRUE`)
	if err != nil {
		return Material{}, err
	}
	var id int64
	if i := slices.IndexFunc(materials, func(m Material) bool { return materialOfSelection(m.Name, m.Spec, selection.Item, selection.Spec) }); i >= 0 {
		id = materials[i].ID
	} else {
		saved, err := s.SaveSelectionAsMaterial(ctx, selectionID)
		if err != nil {
			return Material{}, err
		}
		id = saved.Material.ID
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE materials SET lead_days = ?, vendor = CASE WHEN vendor = '' THEN ? ELSE vendor END, updated_at = ? WHERE id = ?`,
		input.LeadDays, vendor, s.timestamp(), id); err != nil {
		return Material{}, fmt.Errorf("update material lead days: %w", err)
	}
	return s.GetMaterial(ctx, id)
}

type MaterialOrderSelectionState string

const (
	OrderSelectionChanged  MaterialOrderSelectionState = "changed"
	OrderSelectionReopened MaterialOrderSelectionState = "reopened"
)

type orderedPlaceSelection struct {
	ID          int64           `json:"id"`
	Item        string          `json:"item"`
	Spec        string          `json:"spec"`
	Status      SelectionStatus `json:"status"`
	ConfirmedAt *time.Time      `json:"confirmedAt"`
	RejectedAt  *time.Time      `json:"rejectedAt"`
}

var orderedPlaceColumn = `COALESCE((SELECT CAST(json_agg(json_build_object('id', other.id, 'item', other.item, 'spec', other.spec, 'status', other.status,
	'confirmedAt', other.confirmed_at, 'rejectedAt', other.rejected_at)) AS TEXT)
	FROM material_selections s JOIN material_selections other ON ` + selectionSamePlace + ` WHERE s.id = mo.selection_id), '')`

func (o *MaterialOrder) compareWithSelection(rawPlace string) error {
	if o.SelectionID == nil || rawPlace == "" {
		return nil
	}
	var place []orderedPlaceSelection
	if err := json.Unmarshal([]byte(rawPlace), &place); err != nil {
		return fmt.Errorf("decode the ordered selection: %w", err)
	}
	selections := make([]Selection, len(place))
	for i, p := range place {
		selections[i] = Selection{ID: p.ID, Item: p.Item, Spec: p.Spec, Status: p.Status, ConfirmedAt: p.ConfirmedAt, RejectedAt: p.RejectedAt}
	}
	for _, progress := range selectionProgressByPlace(selections) {
		switch {
		case progress.hasDraft || progress.undecided():
			o.SelectionState = OrderSelectionReopened
		case progress.confirmed != nil && progress.confirmed.ID != *o.SelectionID:
			o.SelectionState, o.SelectionNow = OrderSelectionChanged, progress.confirmed.Spec
		}
	}
	return nil
}
