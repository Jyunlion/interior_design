package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type SiteMaterials struct {
	Orders         []OpenMaterialOrder    `json:"orders"`
	ToOrder        []OpenSelectionToOrder `json:"toOrder"`
	Undecided      []UndecidedMaterial    `json:"undecided"`
	SelectionLinks []SelectionLink        `json:"selectionLinks"`
	Requests       []OpenCrewRequest      `json:"requests"`
	ClientItems    []OpenClientItem       `json:"clientItems"`
}

type OpenSelectionToOrder struct {
	SelectionToOrder
	CaseID   int64  `json:"caseId"`
	CaseName string `json:"caseName"`
	Due      bool   `json:"due"`
}

type UndecidedMaterial struct {
	SelectionID  int64  `json:"selectionId"`
	CaseID       int64  `json:"caseId"`
	CaseName     string `json:"caseName"`
	Location     string `json:"location"`
	Item         string `json:"item"`
	Trade        string `json:"trade"`
	CrewStartsOn string `json:"crewStartsOn"`
	DecideBy     string `json:"decideBy"`
	OrderBy      string `json:"orderBy,omitempty"`
	Redo         bool   `json:"redo"`
	Due          bool   `json:"due"`

	Placement domain.MoveInKind `json:"placement,omitempty"`
}

type SelectionLink struct {
	CaseID         int64          `json:"caseId"`
	CaseName       string         `json:"caseName"`
	ClientName     string         `json:"clientName"`
	Token          string         `json:"token"`
	Count          int            `json:"count"`
	Decisions      []OpenDecision `json:"decisions"`
	LastRemindedAt *time.Time     `json:"lastRemindedAt"`
}

type OpenCrewRequest struct {
	ID        int64  `json:"id"`
	CaseID    int64  `json:"caseId"`
	CaseName  string `json:"caseName"`
	Trade     string `json:"trade"`
	Requester string `json:"requester"`
	Item      string `json:"item"`
	Quantity  string `json:"quantity"`
	NeededOn  string `json:"neededOn"`
}

type OpenClientItem struct {
	ID           int64            `json:"id"`
	CaseID       int64            `json:"caseId"`
	CaseName     string           `json:"caseName"`
	Name         string           `json:"name"`
	Quantity     int              `json:"quantity"`
	Trade        string           `json:"trade"`
	Status       ClientItemStatus `json:"status"`
	NeededBy     string           `json:"neededBy"`
	CrewStartsOn string           `json:"crewStartsOn"`
}

type activeCase struct {
	name, clientName, token string
	sent                    bool
	lastRemindedAt          *time.Time
}

func (s *Store) SiteMaterials(ctx context.Context) (SiteMaterials, error) {
	var found SiteMaterials
	var unordered []unorderedSelection
	var cases map[int64]activeCase
	selections, decisions := byCase[Selection]{}, newSelectionDecisions()
	var crews orderingWork
	err := s.concurrently(ctx,
		func(ctx context.Context) (err error) { found.Orders, err = s.OpenMaterialOrders(ctx); return err },
		func(ctx context.Context) (err error) {
			unordered, err = s.selectionsNobodyOrdered(ctx, everyRealCase)
			return err
		},
		func(ctx context.Context) (err error) { cases, err = s.activeCasesByID(ctx); return err },
		func(ctx context.Context) error { return s.loadSelectionsAwaitingCrews(ctx, selections, decisions) },
		func(ctx context.Context) (err error) { crews, err = s.crewStartsOfActiveCases(ctx); return err },
		func(ctx context.Context) (err error) { found.Requests, err = s.openCrewRequests(ctx); return err },
		func(ctx context.Context) (err error) {
			found.ClientItems, err = s.undeliveredClientItems(ctx)
			return err
		},
	)
	if err != nil {
		return SiteMaterials{}, err
	}
	today := s.today()
	decisions.work = crews
	crews.Selections = unordered
	found.ToOrder = crews.openSelectionsToOrder(cases, today)
	found.Undecided, found.SelectionLinks = undecidedMaterials(selections, decisions, cases, today)
	for i := range found.ClientItems {
		item := &found.ClientItems[i]
		item.CrewStartsOn = crews.firstStart(item.CaseID, item.Trade)
	}
	return found, nil
}

func (work orderingWork) openSelectionsToOrder(cases map[int64]activeCase, today string) []OpenSelectionToOrder {
	open := []OpenSelectionToOrder{}
	for _, selection := range work.Selections {
		order := work.toOrder(selection)
		if order.CrewStartsOn == "" && !work.hasOpenVisit(selection.CaseID) {
			continue
		}
		open = append(open, OpenSelectionToOrder{SelectionToOrder: order, CaseID: selection.CaseID, CaseName: cases[selection.CaseID].name,
			Due: domain.OrderDue(order.CrewStartsOn, order.OrderBy, today)})
	}
	return open
}

func undecidedMaterials(selections byCase[Selection], decisions *selectionDecisions, cases map[int64]activeCase, today string) ([]UndecidedMaterial, []SelectionLink) {
	undecided, links := []UndecidedMaterial{}, []SelectionLink{}
	for _, caseID := range slices.Sorted(maps.Keys(cases)) {
		c := cases[caseID]
		listed := selections[caseID]
		decisions.addTo(listed)
		places, seen, waiting := selectionProgressByPlace(listed), map[selectionPlace]bool{}, 0
		crewsLeft, before := decisions.work.hasOpenVisit(caseID), len(undecided)
		for _, selection := range listed {
			progress := places[selection.place()]
			if seen[selection.place()] || !progress.hasDraft && !progress.needsNewOptions() || progress.hasDraft && selection.Status != SelectionDraft {
				continue
			}
			seen[selection.place()] = true
			material := UndecidedMaterial{SelectionID: selection.ID, CaseID: caseID, CaseName: c.name, Location: selection.Location, Item: selection.Item, Redo: !progress.hasDraft}
			decision := selection.Decision
			if material.Redo {
				decision = decisions.ofRejected(*progress.rejected)
			} else {
				waiting++
			}
			if !crewsLeft && decision.CrewStartsOn == "" {
				continue
			}
			material.Trade, material.CrewStartsOn, material.Placement, material.DecideBy = decision.Trade, decision.CrewStartsOn, decision.Placement, decision.By
			material.OrderBy = domain.LatestOrderDayOfDecision(decision.RuleDay)
			material.Due = domain.ChoiceDue(decision.By, decision.RuleDay, decision.CrewStartsOn, today)
			undecided = append(undecided, material)
		}
		if (crewsLeft || len(undecided) > before) && waiting > 0 && c.token != "" && c.sent {
			links = append(links, SelectionLink{CaseID: caseID, CaseName: c.name, ClientName: c.clientName, Token: c.token, Count: waiting,
				Decisions: OpenDecisions(listed), LastRemindedAt: c.lastRemindedAt})
		}
	}
	return undecided, links
}

func (d *selectionDecisions) ofRejected(selection Selection) *SelectionDecision {
	decision := &SelectionDecision{Source: DecideByRule, CrewSupplied: d.rows[selection.ID].crewSupplied}
	decision.addOption(decideRow{}, d.orderOf(selection))
	decision.settle()
	return decision
}

func (s *Store) loadSelectionsAwaitingCrews(ctx context.Context, selections byCase[Selection], decisions *selectionDecisions) error {
	return eachRow(ctx, s.db, "selections of active cases",
		`SELECT `+selectionColumns+`, decide_by_set, lead_days, decide_seen_on, decide_seen_from, crew_supplied_at IS NOT NULL, NULL, NULL, NULL FROM material_selections
		 WHERE case_id IN (SELECT c.id FROM `+realCases+` c WHERE c.archived_at IS NULL AND c.accepted_at IS NULL) ORDER BY case_id, id`, nil,
		func(row rowScanner) error {
			selection, err := decisions.scan(row)
			if err == nil {
				selections.add(selection.CaseID, selection)
			}
			return err
		})
}

func (s *Store) crewStartsOfActiveCases(ctx context.Context) (orderingWork, error) {
	loaded := newSelectionDecisions()
	var starts, materials, placements sql.NullString
	err := s.db.QueryRowContext(ctx, `SELECT (SELECT CAST(json_agg(json_build_object('caseId', ka.case_id, 'trade', ka.trade, 'startsOn', `+crewEntryDayOf("ka")+`)) AS TEXT)
		FROM `+siteVisits+` ka JOIN `+realCases+` c ON c.id = ka.case_id WHERE ka.done_at IS NULL AND c.archived_at IS NULL), CAST(`+libraryLeadTimes+` AS TEXT),
		(SELECT CAST(json_agg(`+placementOf("placed")+`) AS TEXT) FROM `+realCases+` placed WHERE placed.archived_at IS NULL AND placed.accepted_at IS NULL
			AND EXISTS (SELECT 1 FROM material_selections chosen WHERE chosen.case_id = placed.id))`).Scan(&starts, &materials, &placements)
	if err != nil {
		return orderingWork{}, fmt.Errorf("load crew starts of active cases: %w", err)
	}
	if err := loaded.addWork(starts, materials, sql.NullString{}); err != nil {
		return orderingWork{}, err
	}
	if placements.Valid {
		if err := json.Unmarshal([]byte(placements.String), &loaded.work.Placements); err != nil {
			return orderingWork{}, err
		}
	}
	return loaded.work, nil
}

func (s *Store) activeCasesByID(ctx context.Context) (map[int64]activeCase, error) {
	cases := map[int64]activeCase{}
	err := eachRow(ctx, s.db, "active cases",
		`SELECT c.id, c.name, c.client_name, c.selections_reminded_at, link.token, link.sent_at FROM `+realCases+` c
		 LEFT JOIN LATERAL (SELECT token, sent_at FROM share_links WHERE kind = ? AND target_id = c.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) link ON TRUE
		 WHERE c.archived_at IS NULL`, []any{ShareSelections},
		func(row rowScanner) error {
			var id int64
			var c activeCase
			var remindedAt, token, sentAt sql.NullString
			if err := row.Scan(&id, &c.name, &c.clientName, &remindedAt, &token, &sentAt); err != nil {
				return err
			}
			c.token, c.sent, c.lastRemindedAt = token.String, sentAt.Valid, parseTime(remindedAt)
			cases[id] = c
			return nil
		})
	return cases, err
}

func (s *Store) openCrewRequests(ctx context.Context) ([]OpenCrewRequest, error) {
	requests := []OpenCrewRequest{}
	err := eachRow(ctx, s.db, "open crew requests",
		`SELECT r.id, r.case_id, c.name, a.trade, r.requester, r.item, r.quantity, r.needed_on`+crewRequestFrom+` JOIN `+realCases+` c ON c.id = r.case_id
		 WHERE c.archived_at IS NULL AND r.status = ? ORDER BY r.id`, []any{CrewRequestOpen},
		func(row rowScanner) error {
			var request OpenCrewRequest
			err := row.Scan(&request.ID, &request.CaseID, &request.CaseName, &request.Trade, &request.Requester, &request.Item, &request.Quantity, &request.NeededOn)
			requests = append(requests, request)
			return err
		})
	return requests, err
}

func (s *Store) undeliveredClientItems(ctx context.Context) ([]OpenClientItem, error) {
	items := []OpenClientItem{}
	err := eachRow(ctx, s.db, "undelivered client items",
		`SELECT i.id, i.case_id, c.name, i.name, i.quantity, i.trade, i.status, i.needed_by, i.needs_size FROM client_supplied_items i JOIN `+realCases+` c ON c.id = i.case_id
		 WHERE c.archived_at IS NULL AND i.status <> ? ORDER BY i.id`, []any{ClientItemDelivered},
		func(row rowScanner) error {
			var item OpenClientItem
			var listed ClientItem
			if err := row.Scan(&item.ID, &item.CaseID, &item.CaseName, &item.Name, &item.Quantity, &listed.Trade, &listed.Status, &listed.NeededBy, &listed.NeedsSize); err != nil {
				return err
			}
			item.Trade, item.Status, item.NeededBy = listed.Trade, listed.Status, listed.NeededBy
			if !listed.SizeOnly() {
				items = append(items, item)
			}
			return nil
		})
	return items, err
}
