package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type SelectionDecideByInput struct {
	DecideBy *string `json:"decideBy"`
	LeadDays *int    `json:"leadDays"`
}

type SelectionDecisionQuery struct {
	Location string
	Item     string
	Spec     string
	Trade    string
	LeadDays *int
}

type DecideBySource string

const (
	DecideByRule     DecideBySource = "rule"
	DecideByDesigner DecideBySource = "designer"
	DecideByCleared  DecideBySource = "cleared"
)

type SelectionDecision struct {
	By          string `json:"by"`
	ChangedFrom string `json:"changedFrom,omitempty"`

	Source       DecideBySource `json:"source,omitempty"`
	RuleDay      string         `json:"ruleDay,omitempty"`
	Trade        string         `json:"trade,omitempty"`
	CrewStartsOn string         `json:"crewStartsOn,omitempty"`
	CrewSupplied bool           `json:"crewSupplied,omitempty"`

	Placement domain.MoveInKind `json:"placement,omitempty"`

	seenOn, seenFrom string
}

type OpenDecision struct {
	Location    string `json:"location"`
	Item        string `json:"item"`
	By          string `json:"by"`
	ChangedFrom string `json:"changedFrom,omitempty"`
}

type ShownDecideDay struct {
	SelectionID int64
	Day         string
}

var openCrewStarts = `SELECT CAST(json_agg(json_build_object('caseId', ka.case_id, 'trade', ka.trade, 'startsOn', ` + crewEntryDayOf("ka") + `)) AS TEXT)
	FROM ` + siteVisits + ` ka JOIN cases c ON c.id = ka.case_id
	WHERE ka.done_at IS NULL AND c.accepted_at IS NULL AND ka.case_id = `

var selectionDecisionColumns = `, decide_by_set, lead_days, decide_seen_on, decide_seen_from, crew_supplied_at IS NOT NULL,
	CASE WHEN status = '` + string(SelectionDraft) + `' AND ROW_NUMBER() OVER (PARTITION BY case_id ORDER BY status <> '` + string(SelectionDraft) + `', id) = 1 THEN
		(` + openCrewStarts + `material_selections.case_id) END,
	CASE WHEN status = '` + string(SelectionDraft) + `' AND ROW_NUMBER() OVER (ORDER BY status <> '` + string(SelectionDraft) + `', id) = 1 THEN CAST(` + libraryLeadTimes + ` AS TEXT) END,
	CASE WHEN status = '` + string(SelectionDraft) + `' AND ROW_NUMBER() OVER (PARTITION BY case_id ORDER BY status <> '` + string(SelectionDraft) + `', id) = 1 THEN
		(` + openPlacement + `material_selections.case_id) END`

var openPlacement = `SELECT CAST(` + placementOf("placed") + ` AS TEXT) FROM cases placed WHERE placed.accepted_at IS NULL AND placed.id = `

type decideRow struct {
	set              sql.NullString
	leadDays         *int
	seenOn, seenFrom string
	crewSupplied     bool
}

type selectionDecisions struct {
	work orderingWork
	rows map[int64]decideRow
}

func newSelectionDecisions() *selectionDecisions {
	return &selectionDecisions{rows: map[int64]decideRow{}}
}

func (d *selectionDecisions) scan(row rowScanner) (Selection, error) {
	var decide decideRow
	var starts, materials, placement sql.NullString
	selection, err := scanSelection(row, &decide.set, &decide.leadDays, &decide.seenOn, &decide.seenFrom, &decide.crewSupplied, &starts, &materials, &placement)
	if err != nil {
		return Selection{}, err
	}
	if err := d.addWork(starts, materials, placement); err != nil {
		return Selection{}, err
	}
	selection.decideSeenOn = decide.seenOn
	d.rows[selection.ID] = decide
	return selection, nil
}

func (d *selectionDecisions) addWork(starts, materials, placement sql.NullString) error {
	if starts.Valid {
		var open []caseCrewStart
		if err := json.Unmarshal([]byte(starts.String), &open); err != nil {
			return fmt.Errorf("decode crew starts of selections: %w", err)
		}
		d.work.Starts = append(d.work.Starts, open...)
	}
	if materials.Valid {
		if err := json.Unmarshal([]byte(materials.String), &d.work.Materials); err != nil {
			return fmt.Errorf("decode material lead times: %w", err)
		}
	}
	if placement.Valid {
		var placed casePlacement
		if err := json.Unmarshal([]byte(placement.String), &placed); err != nil {
			return err
		}
		d.work.Placements = append(d.work.Placements, placed)
	}
	return nil
}

func (d *selectionDecisions) addTo(selections []Selection) {
	supplied := map[selectionPlace]bool{}
	for _, selection := range selections {
		supplied[selection.place()] = supplied[selection.place()] || d.rows[selection.ID].crewSupplied
	}
	places := map[selectionPlace]*SelectionDecision{}
	for i := range selections {
		selection := &selections[i]
		if selection.Status != SelectionDraft {
			continue
		}
		decision := places[selection.place()]
		if decision == nil {
			decision = &SelectionDecision{Source: DecideByRule, CrewSupplied: supplied[selection.place()]}
			places[selection.place()] = decision
		}
		row := d.rows[selection.ID]
		order := d.orderOf(*selection)
		if order.LeadDays > 0 || order.InStock {
			selection.LeadDays = &order.LeadDays
		}
		decision.addOption(row, order)
		selection.Decision = decision
	}
	for _, decision := range places {
		decision.settle()
	}
}

func (d *selectionDecisions) orderOf(selection Selection) SelectionToOrder {
	return d.work.toOrder(unorderedSelection{CaseID: selection.CaseID, Location: selection.Location, Item: selection.Item, Spec: selection.Spec, Trade: selection.Trade,
		LeadDays: d.rows[selection.ID].leadDays, clientBuys: selection.ClientBuys})
}

func (d *SelectionDecision) addOption(row decideRow, order SelectionToOrder) {
	if d.seenOn == "" && d.seenFrom == "" {
		d.seenOn, d.seenFrom = row.seenOn, row.seenFrom
	}
	if row.set.Valid && d.Source == DecideByRule {
		d.By, d.Source = row.set.String, DecideByDesigner
		if d.By == "" {
			d.Source = DecideByCleared
		}
	}
	day := domain.ClientDecideDay(order.OrderBy)
	if d.CrewSupplied {
		day = ""
	}
	known := d.Trade != "" || d.CrewStartsOn != "" || d.Placement != ""
	if !known || (d.CrewStartsOn == "" && order.CrewStartsOn != "") || earlierDay(day, d.RuleDay) {
		d.Trade, d.CrewStartsOn, d.Placement = order.Trade, order.CrewStartsOn, order.Placement
	}
	if earlierDay(day, d.RuleDay) {
		d.RuleDay = day
	}
}

func (d *SelectionDecision) settle() {
	if d.Source == DecideByRule {
		d.By = d.RuleDay
	}
	d.ChangedFrom = d.seenFrom
	if d.seenOn != "" && d.seenOn != d.By {
		d.ChangedFrom = d.seenOn
	}
	if d.ChangedFrom == d.By {
		d.ChangedFrom = ""
	}
}

func (d *SelectionDecision) forClient() *SelectionDecision {
	if d == nil || (d.By == "" && d.ChangedFrom == "") {
		return nil
	}
	return &SelectionDecision{By: d.By, ChangedFrom: d.ChangedFrom}
}

func OpenDecisions(selections []Selection) []OpenDecision {
	open := []OpenDecision{}
	listed := map[selectionPlace]bool{}
	for _, selection := range selections {
		shown := selection.Decision.forClient()
		if shown == nil || listed[selection.place()] {
			continue
		}
		listed[selection.place()] = true
		open = append(open, OpenDecision{Location: selection.Location, Item: selection.Item, By: shown.By, ChangedFrom: shown.ChangedFrom})
	}
	sort.SliceStable(open, func(i, j int) bool { return open[i].By != open[j].By && earlierDay(open[i].By, open[j].By) })
	return open
}

func UnseenDecideDays(selections []Selection) []ShownDecideDay {
	unseen := []ShownDecideDay{}
	for _, selection := range selections {
		if selection.Decision != nil && selection.Decision.By != selection.decideSeenOn {
			unseen = append(unseen, ShownDecideDay{SelectionID: selection.ID, Day: selection.Decision.By})
		}
	}
	return unseen
}

func UnseenFirstDecideDay(selections []Selection) []ShownDecideDay {
	open := OpenDecisions(selections)
	if len(open) == 0 {
		return nil
	}
	return UnseenDecideDays(slices.DeleteFunc(slices.Clone(selections), func(selection Selection) bool {
		return selection.Location != open[0].Location || selection.Item != open[0].Item
	}))
}

func (s *Store) RecordDecideDaysSeen(ctx context.Context, shown []ShownDecideDay) error {
	if len(shown) == 0 {
		return nil
	}
	ids, days := make([]int64, len(shown)), make([]string, len(shown))
	for i, day := range shown {
		ids[i], days[i] = day.SelectionID, day.Day
	}
	_, err := s.db.ExecContext(ctx,
		`UPDATE material_selections s SET decide_seen_from = CASE WHEN s.decide_seen_on <> '' THEN s.decide_seen_on ELSE s.decide_seen_from END, decide_seen_on = v.day
		 FROM unnest(CAST(? AS BIGINT[]), CAST(? AS TEXT[])) AS v(id, day) WHERE s.id = v.id AND s.decide_seen_on <> v.day`, ids, days)
	if err != nil {
		return fmt.Errorf("record decide days the client saw: %w", err)
	}
	return nil
}

func (input SelectionDecideByInput) validate() error {
	if input.DecideBy != nil && *input.DecideBy != "" {
		if _, err := time.Parse(time.DateOnly, *input.DecideBy); err != nil {
			return fmt.Errorf("%w: decide-by date must be a date", ErrInvalid)
		}
	}
	if input.LeadDays != nil && (*input.LeadDays < 0 || *input.LeadDays > maxMaterialLeadDays) {
		return fmt.Errorf("%w: selection lead days are out of range", ErrInvalid)
	}
	return nil
}

func (s *Store) SetSelectionDecideBy(ctx context.Context, selectionID int64, input SelectionDecideByInput) error {
	if err := input.validate(); err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		caseID, err := unansweredSelectionCase(ctx, tx, selectionID)
		if err != nil {
			return err
		}
		if err := decidePlaceBy(ctx, tx, selectionID, input); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func decidePlaceBy(ctx context.Context, tx *Tx, selectionID int64, input SelectionDecideByInput) error {
	tx.later(`UPDATE material_selections s SET decide_by_set = ?, lead_days = COALESCE(CAST(? AS INTEGER), s.lead_days)
		 WHERE s.status = ? AND EXISTS (SELECT 1 FROM material_selections other WHERE `+selectionSamePlace+` AND other.id = ?)`,
		input.DecideBy, input.LeadDays, SelectionDraft, selectionID)
	return nil
}

func (s *Store) PreviewSelectionDecision(ctx context.Context, caseID int64, query SelectionDecisionQuery) (SelectionDecision, error) {
	if err := (SelectionDecideByInput{LeadDays: query.LeadDays}).validate(); err != nil {
		return SelectionDecision{}, err
	}
	planned := Selection{CaseID: caseID, Location: strings.TrimSpace(query.Location), Item: strings.TrimSpace(query.Item), Spec: strings.TrimSpace(query.Spec),
		Trade: strings.TrimSpace(query.Trade), Status: SelectionDraft}
	selections, err := s.ListSelections(ctx, caseID)
	if err != nil {
		return SelectionDecision{}, err
	}
	decisions := newSelectionDecisions()
	var starts, materials, placement sql.NullString
	if err := s.db.QueryRowContext(ctx, `SELECT (`+openCrewStarts+`?), CAST(`+libraryLeadTimes+` AS TEXT), (`+openPlacement+`?)`, caseID, caseID).Scan(&starts, &materials, &placement); err != nil {
		return SelectionDecision{}, fmt.Errorf("load what a selection waits for: %w", err)
	}
	if err := decisions.addWork(starts, materials, placement); err != nil {
		return SelectionDecision{}, err
	}
	decisions.rows[planned.ID] = decideRow{leadDays: query.LeadDays}
	place := []Selection{planned}
	err = eachRow(ctx, s.db, "options of a planned selection",
		`SELECT id, decide_by_set, lead_days, crew_supplied_at IS NOT NULL FROM material_selections WHERE case_id = ? AND location = ? AND item = ?`,
		[]any{caseID, planned.Location, planned.Item}, func(row rowScanner) error {
			var id int64
			var option decideRow
			if err := row.Scan(&id, &option.set, &option.leadDays, &option.crewSupplied); err != nil {
				return err
			}
			decisions.rows[id] = option
			return nil
		})
	if err != nil {
		return SelectionDecision{}, err
	}
	for _, selection := range selections {
		if selection.place() == planned.place() {
			place = append(place, selection)
			place[0].ClientBuys = selection.ClientBuys
		}
	}
	decisions.addTo(place)
	return *place[0].Decision, nil
}
