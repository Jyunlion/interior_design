package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

const maxPlanPhotoChoices = 60

type PlanItem struct {
	Kind    PlanPinKind `json:"kind"`
	ID      int64       `json:"id"`
	Space   string      `json:"space"`
	Title   string      `json:"title"`
	Detail  string      `json:"detail,omitempty"`
	Caution string      `json:"caution,omitempty"`
	Done    bool        `json:"done,omitempty"`
	Options []int64     `json:"options,omitempty"`
	PhotoID int64       `json:"photoId,omitempty"`
}

type PlanDrawing struct {
	DocumentID int64    `json:"documentId"`
	GroupID    int64    `json:"groupId"`
	Title      string   `json:"title"`
	Version    int64    `json:"version"`
	Trades     []string `json:"trades,omitempty"`
	Pins       int      `json:"pins"`
	Unchecked  bool     `json:"unchecked,omitempty"`
}

type DrawingPlan struct {
	PlanDrawing
	ContentType string        `json:"contentType"`
	Image       string        `json:"image"`
	Page        int           `json:"page"`
	Pages       int           `json:"pages,omitempty"`
	Signed      bool          `json:"signed"`
	Marks       []PlanPin     `json:"marks"`
	Items       []PlanItem    `json:"items"`
	Elsewhere   []PlanSpot    `json:"elsewhere"`
	Drawings    []PlanDrawing `json:"drawings"`
	Viewers     []PlanViewer  `json:"viewers"`
}

type PlanSpot struct {
	Kind    PlanPinKind `json:"kind"`
	ItemID  int64       `json:"itemId"`
	GroupID int64       `json:"groupId"`
	PinID   int64       `json:"pinId"`
}

type PlanSpots struct {
	Drawings []PlanDrawing `json:"drawings"`
	Spots    []PlanSpot    `json:"spots"`
	Unplaced int           `json:"unplaced"`
}

type SharedPlan struct {
	DocumentID int64      `json:"documentId"`
	Image      string     `json:"image"`
	Marks      []PlanPin  `json:"marks"`
	Items      []PlanItem `json:"items"`
}

type planSources struct {
	documents  []CaseDocument
	pins       []PlanPin
	outlets    []Outlet
	cabinets   []Cabinet
	selections byCase[Selection]
	punch      []PunchItem
	photos     []PlanItem
}

func joinedFacts(facts ...string) string {
	return strings.Join(slices.DeleteFunc(facts, func(fact string) bool { return fact == "" }), "・")
}

func labelled(label, text string) string {
	if text == "" {
		return ""
	}
	return label + text
}

func outletPlanItem(id int64, spec OutletSpec) PlanItem {
	item := PlanItem{Kind: PlanOutlet, ID: id, Space: spec.Space}
	if spec.Kind == clientOutletKind {
		item.Title, item.Detail = spec.Purpose, "還沒定規格"
		return item
	}
	height := "高度未定"
	if spec.HeightCm != nil {
		height = fmt.Sprintf("離地 %d cm", *spec.HeightCm)
	}
	item.Title = fmt.Sprintf("%s ×%d", spec.Kind, spec.Quantity)
	item.Detail = joinedFacts(spec.Purpose, height, labelled("備註：", spec.Note))
	return item
}

func planSizeText(label string, size *int) string {
	if size == nil {
		return label + "未定"
	}
	return fmt.Sprintf("%s %d", label, *size)
}

func cabinetPlanItem(id int64, spec CabinetSpec) PlanItem {
	item := PlanItem{Kind: PlanCabinet, ID: id, Space: spec.Space, Title: spec.Name}
	if spec.Kind == CabinetRequested {
		item.Detail = "還沒定規格"
		return item
	}
	height := planSizeText("高", spec.HeightCm)
	if spec.ToCeiling {
		height = "高到頂"
	}
	size := strings.Join([]string{planSizeText("寬", spec.WidthCm), planSizeText("深", spec.DepthCm), height}, " × ")
	item.Detail = joinedFacts(string(spec.Kind), string(spec.Form), size+"（cm）", labelled("門板：", spec.Door), labelled("備註：", spec.Note))
	return item
}

func punchPlanItem(id int64, location, description, trade string, fixed bool) PlanItem {
	state := "待改善"
	if fixed {
		state = "已改善"
	}
	return PlanItem{Kind: PlanPunch, ID: id, Space: location, Title: description, Detail: joinedFacts(trade, state), Done: fixed}
}

func selectionPlanItems(selections []Selection) ([]PlanItem, map[selectionPlace]int64) {
	items, firstOf := []PlanItem{}, map[selectionPlace]int64{}
	progress := selectionProgressByPlace(selections)
	options, rows := map[selectionPlace]int{}, map[selectionPlace][]int64{}
	for _, selection := range selections {
		rows[selection.place()] = append(rows[selection.place()], selection.ID)
		if selection.Status == SelectionDraft {
			options[selection.place()]++
		}
	}
	for _, selection := range selections {
		place := selection.place()
		if _, listed := firstOf[place]; listed {
			continue
		}
		firstOf[place] = selection.ID
		item := PlanItem{Kind: PlanSelection, ID: selection.ID, Space: place.location, Title: place.item, Options: rows[place]}
		switch chosen := progress[place]; {
		case chosen.needsNewOptions():
			item.Detail = "業主都不喜歡，要重選"
		case chosen.changing():
			item.Detail = chosen.confirmed.Spec + "（業主想換，還沒定）"
		case chosen.hasDraft:
			item.Detail = fmt.Sprintf("%d 個選項，還沒定", options[place])
		case chosen.confirmed != nil:
			item.Detail = chosen.confirmed.Spec
		}
		items = append(items, item)
	}
	return items, firstOf
}

func (s *Store) readPlanSources(caseID int64, sources *planSources) []func(context.Context) error {
	return []func(context.Context) error{
		readInto(&sources.documents, func(ctx context.Context) ([]CaseDocument, error) {
			return s.queryDocuments(ctx, `case_id = ? AND category = ?`, caseID, DocumentDrawing)
		}),
		readOf(&sources.pins, caseID, s.CasePlanPins),
		readInto(&sources.outlets, func(ctx context.Context) ([]Outlet, error) {
			return outletList.queryItems(ctx, s.db, `case_id = ?`, caseID)
		}),
		readInto(&sources.cabinets, func(ctx context.Context) ([]Cabinet, error) {
			return cabinetList.queryItems(ctx, s.db, `case_id = ?`, caseID)
		}),
		readInto(&sources.selections, func(ctx context.Context) (byCase[Selection], error) {
			return s.selectionsForCases(ctx, []int64{caseID})
		}),
		readOf(&sources.punch, caseID, s.punchItemsForPlan),
	}
}

func (s *Store) punchItemsForPlan(ctx context.Context, caseID int64) ([]PunchItem, error) {
	items := []PunchItem{}
	err := eachRow(ctx, s.db, "punch items for plan", `SELECT `+punchItemColumns+`, (SELECT MIN(p.id) FROM photos p WHERE p.punch_item_id = punch_items.id) FROM punch_items WHERE case_id = ? ORDER BY CASE WHEN status = ? THEN 0 ELSE 1 END, id`, []any{caseID, PunchOpen},
		func(row rowScanner) error {
			var photoID sql.NullInt64
			item, err := scanPunchItem(row, &photoID)
			if photoID.Valid {
				item.PhotoIDs = []int64{photoID.Int64}
			}
			items = append(items, item)
			return err
		})
	return items, err
}

func (s *Store) sitePhotosForPlan(ctx context.Context, caseID int64) ([]PlanItem, error) {
	items := []PlanItem{}
	err := eachRow(ctx, s.db, "site photos for plan",
		`SELECT p.id, l.log_date FROM photos p JOIN site_logs l ON l.id = p.site_log_id WHERE p.case_id = ?
		 ORDER BY EXISTS (SELECT 1 FROM plan_pins pin WHERE pin.photo_id = p.id) DESC, l.log_date DESC, p.id DESC LIMIT ?`, []any{caseID, maxPinsPerDrawing + maxPlanPhotoChoices},
		func(row rowScanner) error {
			var id int64
			var day string
			if err := row.Scan(&id, &day); err != nil {
				return err
			}
			items = append(items, photoPlanItem(id, day))
			return nil
		})
	return items, err
}

func photoPlanItem(id int64, day string) PlanItem {
	item := PlanItem{Kind: PlanPhoto, ID: id, Title: "工地照片"}
	if _, monthDay, dated := strings.Cut(day, "-"); dated {
		item.Title = strings.ReplaceAll(strings.TrimPrefix(monthDay, "0"), "-", "/") + " 工地照片"
	}
	return item
}

func (sources planSources) items(caseID int64) ([]PlanItem, map[selectionPlace]int64) {
	items := []PlanItem{}
	for _, outlet := range sources.outlets {
		items = append(items, outletPlanItem(outlet.ID, outlet.OutletSpec))
	}
	for _, cabinet := range sources.cabinets {
		items = append(items, cabinetPlanItem(cabinet.ID, cabinet.CabinetSpec))
	}
	selections, firstOf := selectionPlanItems(sources.selections.of(caseID))
	items = append(items, selections...)
	for _, punch := range sources.punch {
		item := punchPlanItem(punch.ID, punch.Location, punch.Description, punch.Trade, punch.Status == PunchFixed)
		if len(punch.PhotoIDs) > 0 {
			item.PhotoID = punch.PhotoIDs[0]
		}
		items = append(items, item)
	}
	return append(items, sources.photos...), firstOf
}

func (pin PlanPin) onFirstOption(firstOf map[selectionPlace]int64) PlanPin {
	if first, ok := firstOf[pin.place]; ok && pin.Kind == PlanSelection {
		pin.ItemID = first
	}
	return pin
}

func planDrawings(documents []CaseDocument, pins []PlanPin) []PlanDrawing {
	counts := map[int64]int{}
	for _, pin := range pins {
		counts[pin.groupID]++
	}
	drawings := []PlanDrawing{}
	for _, document := range latestDrawings(documents) {
		drawings = append(drawings, PlanDrawing{DocumentID: document.ID, GroupID: document.GroupID, Title: document.Title, Version: document.Version,
			Trades: document.Trades, Pins: counts[document.GroupID], Unchecked: document.pinsUnchecked && counts[document.GroupID] > 0})
	}
	return drawings
}

func (s *Store) DrawingPlan(ctx context.Context, caseID, groupID int64) (DrawingPlan, error) {
	var sources planSources
	var viewers planViewerReads
	reads := append(s.readPlanSources(caseID, &sources), readOf(&sources.photos, caseID, s.sitePhotosForPlan),
		readOf(&viewers.crews, caseID, s.crewsSeeingPins), readOf(&viewers.client, caseID, s.ClientPlanContent))
	if err := s.concurrently(ctx, reads...); err != nil {
		return DrawingPlan{}, err
	}
	drawings := planDrawings(sources.documents, sources.pins)
	index := slices.IndexFunc(drawings, func(drawing PlanDrawing) bool { return drawing.GroupID == groupID })
	if index < 0 {
		return DrawingPlan{}, ErrNotFound
	}
	document := sources.documents[slices.IndexFunc(sources.documents, func(document CaseDocument) bool { return document.ID == drawings[index].DocumentID })]
	items, firstOf := sources.items(caseID)
	plan := DrawingPlan{PlanDrawing: drawings[index], ContentType: document.ContentType, Image: document.planImage(), Page: planPageOf(document, sources.documents), Pages: document.Pages,
		Signed: document.Approval != nil && document.Approval.ConfirmedAt != nil, Marks: []PlanPin{}, Items: items, Elsewhere: []PlanSpot{}, Drawings: drawings, Viewers: []PlanViewer{}}
	if !plan.Unchecked {
		plan.Viewers = viewers.of(document, sources.selections.of(caseID))
	}
	for _, pin := range sources.pins {
		pin = pin.onFirstOption(firstOf)
		if pin.groupID == groupID {
			plan.Marks = append(plan.Marks, pin)
		} else if pin.Kind != PlanNote {
			plan.Elsewhere = append(plan.Elsewhere, PlanSpot{Kind: pin.Kind, ItemID: pin.ItemID, GroupID: pin.groupID, PinID: pin.ID})
		}
	}
	return plan, nil
}

func planPageOf(document CaseDocument, versions []CaseDocument) int {
	if document.Page > 0 {
		return document.Page
	}
	for _, version := range versions {
		if version.GroupID == document.GroupID && version.Version < document.Version && version.Page > 0 {
			return version.Page
		}
	}
	return 0
}

func (s *Store) PlanSpots(ctx context.Context, caseID int64) (PlanSpots, error) {
	var sources planSources
	if err := s.concurrently(ctx, s.readPlanSources(caseID, &sources)...); err != nil {
		return PlanSpots{}, err
	}
	spots := PlanSpots{Drawings: planDrawings(sources.documents, sources.pins), Spots: []PlanSpot{}}
	items, firstOf := sources.items(caseID)
	placed := map[PlanSpot]bool{}
	for _, pin := range sources.pins {
		pin = pin.onFirstOption(firstOf)
		if pin.Kind == PlanNote {
			continue
		}
		placed[PlanSpot{Kind: pin.Kind, ItemID: pin.ItemID}] = true
		for _, itemID := range rowsOfItem(pin, sources.selections.of(caseID)) {
			spots.Spots = append(spots.Spots, PlanSpot{Kind: pin.Kind, ItemID: itemID, GroupID: pin.groupID, PinID: pin.ID})
		}
	}
	for _, item := range items {
		if !item.Done && !placed[PlanSpot{Kind: item.Kind, ItemID: item.ID}] {
			spots.Unplaced++
		}
	}
	return spots, nil
}

func rowsOfItem(pin PlanPin, selections []Selection) []int64 {
	if pin.Kind != PlanSelection {
		return []int64{pin.ItemID}
	}
	rows := []int64{}
	for _, selection := range selections {
		if selection.place() == pin.place {
			rows = append(rows, selection.ID)
		}
	}
	return rows
}

type planItemKey struct {
	kind PlanPinKind
	id   int64
}

func sharedPlans(documents []CaseDocument, pins []PlanPin, itemOf func(PlanPin) (PlanItem, bool)) []SharedPlan {
	plans := []SharedPlan{}
	for _, document := range documents {
		if document.Category != DocumentDrawing || document.pinsUnchecked || document.planImage() == "" {
			continue
		}
		plan := SharedPlan{DocumentID: document.ID, Image: document.planImage(), Marks: []PlanPin{}, Items: []PlanItem{}}
		listed := map[planItemKey]bool{}
		for _, pin := range pins {
			if pin.groupID != document.GroupID {
				continue
			}
			item, visible := itemOf(pin)
			if !visible {
				continue
			}
			item.ID = pin.ItemID
			pin.Note = ""
			pin.Number = len(plan.Marks) + 1
			plan.Marks = append(plan.Marks, pin)
			if key := (planItemKey{kind: item.Kind, id: item.ID}); !listed[key] {
				listed[key] = true
				plan.Items = append(plan.Items, item)
			}
		}
		if len(plan.Marks) > 0 {
			plans = append(plans, plan)
		}
	}
	return plans
}

type CrewPlanContent struct {
	Trade      string
	Drawings   []CaseDocument
	Pins       []PlanPin
	Outlets    *CrewOutlets
	Cabinets   *CrewCabinets
	Selections []CrewPlanSelection
	Punch      []CrewPlanPunch
}

type CrewPlanSelection struct {
	Location string
	Item     string
	Spec     string
	Settled  bool
	Changing bool
}

type CrewPlanPunch struct {
	ID          int64
	Location    string
	Description string
}

func (outlets CrewOutlets) caution(outlet CrewOutlet) string {
	switch {
	case outlets.Revising:
		return "設計師正在修改，先不要開槽配線"
	case outlets.ConfirmedAt == nil:
		return "業主還沒確認，先不要開槽配線"
	case outlet.Checking || outlet.Kind == clientOutletKind:
		return "還沒定案，先不要做"
	}
	return ""
}

func (cabinets CrewCabinets) caution(cabinet CrewCabinet) string {
	switch {
	case cabinets.Revising:
		return "設計師正在修改，先不要下料"
	case cabinets.ConfirmedAt == nil:
		return "業主還沒確認，先不要下料"
	case cabinet.Checking || cabinet.Kind == CabinetRequested:
		return "還沒定案，先不要下料"
	case cabinet.WidthCm == nil || cabinet.DepthCm == nil || (cabinet.HeightCm == nil && !cabinet.ToCeiling):
		return "尺寸還沒定，先不要下料"
	}
	return ""
}

func CrewPlans(content CrewPlanContent) []SharedPlan {
	items := map[planItemKey]PlanItem{}
	add := func(item PlanItem) { items[planItemKey{kind: item.Kind, id: item.ID}] = item }
	if content.Outlets != nil {
		for _, outlet := range content.Outlets.Lines {
			item := outletPlanItem(outlet.ID, outlet.OutletSpec)
			item.Caution = content.Outlets.caution(outlet)
			add(item)
		}
	}
	if content.Cabinets != nil {
		lines := make([]CrewCabinetLine, len(content.Cabinets.Lines))
		for i, cabinet := range content.Cabinets.Lines {
			lines[i] = cabinet.CrewCabinetLine
		}
		concerns := cabinetsConcerning(content.Trade, lines)
		for _, cabinet := range content.Cabinets.Lines {
			if concerns(cabinet.CrewCabinetLine) {
				item := cabinetPlanItem(cabinet.ID, cabinet.CabinetSpec)
				item.Caution = content.Cabinets.caution(cabinet)
				add(item)
			}
		}
	}
	for _, punch := range content.Punch {
		add(punchPlanItem(punch.ID, punch.Location, punch.Description, "", false))
	}
	selections := map[selectionPlace]PlanItem{}
	for _, selection := range content.Selections {
		if selection.Settled {
			item := PlanItem{Kind: PlanSelection, Space: selection.Location, Title: selection.Item, Detail: selection.Spec}
			if selection.Changing {
				item.Caution = "業主想換這一項，先暫停"
			}
			selections[selectionPlace{location: selection.Location, item: selection.Item}] = item
		}
	}
	own := slices.DeleteFunc(slices.Clone(content.Drawings), func(drawing CaseDocument) bool {
		return len(drawing.Trades) > 0 && !taggedForTrade(drawing.Trades, content.Trade)
	})
	return sharedPlans(own, content.Pins, func(pin PlanPin) (PlanItem, bool) {
		if pin.Kind == PlanSelection {
			item, ok := selections[pin.place]
			return item, ok
		}
		item, ok := items[planItemKey{kind: pin.Kind, id: pin.ItemID}]
		return item, ok
	})
}

type ClientPlanContent struct {
	Pins     []PlanPin
	Outlets  []OutletLine
	Cabinets []CabinetLine
}

func (s *Store) ClientPlanContent(ctx context.Context, caseID int64) (ClientPlanContent, error) {
	content := ClientPlanContent{Pins: []PlanPin{}}
	var outlets, cabinets sql.NullString
	err := eachRow(ctx, s.db, "client plan pins",
		`SELECT `+planPinColumns+`, (SELECT sent_lines FROM case_outlet_lists WHERE case_id = p.case_id), (SELECT sent_lines FROM case_cabinet_lists WHERE case_id = p.case_id)
		 FROM plan_pins p LEFT JOIN material_selections s ON s.id = p.selection_id WHERE p.case_id = ? AND p.kind = ANY(?) ORDER BY p.drawing_group_id, p.number`,
		[]any{caseID, []string{string(PlanOutlet), string(PlanCabinet), string(PlanSelection)}},
		func(row rowScanner) error {
			pin, err := scanPlanPin(row, &outlets, &cabinets)
			content.Pins = append(content.Pins, pin)
			return err
		})
	if err != nil {
		return content, err
	}
	if err := decodeSentLines(outlets, &content.Outlets); err != nil {
		return content, err
	}
	return content, decodeSentLines(cabinets, &content.Cabinets)
}

func decodeSentLines[L any](lines sql.NullString, target *[]L) error {
	if lines.String == "" {
		return nil
	}
	if err := json.Unmarshal([]byte(lines.String), target); err != nil {
		return fmt.Errorf("decode sent list of plan: %w", err)
	}
	return nil
}

func ClientPlans(documents []CaseDocument, content ClientPlanContent, selections []Selection) []SharedPlan {
	items := map[planItemKey]PlanItem{}
	for _, line := range content.Outlets {
		items[planItemKey{kind: PlanOutlet, id: line.ID}] = outletPlanItem(line.ID, line.OutletSpec)
	}
	for _, line := range content.Cabinets {
		items[planItemKey{kind: PlanCabinet, id: line.ID}] = cabinetPlanItem(line.ID, line.CabinetSpec)
	}
	places := selectionProgressByPlace(selections)
	return sharedPlans(documents, content.Pins, func(pin PlanPin) (PlanItem, bool) {
		if pin.Kind != PlanSelection {
			item, ok := items[planItemKey{kind: pin.Kind, id: pin.ItemID}]
			return item, ok
		}
		progress := places[pin.place]
		if progress.confirmed == nil || progress.undecided() {
			return PlanItem{}, false
		}
		return PlanItem{Kind: PlanSelection, Space: pin.place.location, Title: pin.place.item, Detail: progress.confirmed.Spec}, true
	})
}
