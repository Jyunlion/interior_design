package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"sort"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type SelectionDecideByInput struct {
	DecideBy *string `json:"decideBy"`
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

const selectionDecisionColumns = `, decide_by_set, decide_seen_on, decide_seen_from, crew_supplied_at IS NOT NULL,
	CASE WHEN status = '` + string(SelectionDraft) + `' AND ROW_NUMBER() OVER (PARTITION BY case_id ORDER BY status <> '` + string(SelectionDraft) + `', id) = 1 THEN
		(SELECT CAST(json_agg(json_build_object('caseId', ka.case_id, 'trade', ka.trade, 'startsOn', ka.starts_on)) AS TEXT)
			FROM crew_assignments ka JOIN cases c ON c.id = ka.case_id
			WHERE ka.case_id = material_selections.case_id AND ka.done_at IS NULL AND c.accepted_at IS NULL) END,
	CASE WHEN status = '` + string(SelectionDraft) + `' AND ROW_NUMBER() OVER (ORDER BY status <> '` + string(SelectionDraft) + `', id) = 1 THEN CAST(` + libraryLeadTimes + ` AS TEXT) END`

type decideRow struct {
	set              sql.NullString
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
	var starts, materials sql.NullString
	selection, err := scanSelection(row, &decide.set, &decide.seenOn, &decide.seenFrom, &decide.crewSupplied, &starts, &materials)
	if err != nil {
		return Selection{}, err
	}
	if starts.Valid {
		var open []caseCrewStart
		if err := json.Unmarshal([]byte(starts.String), &open); err != nil {
			return Selection{}, fmt.Errorf("decode crew starts of selections: %w", err)
		}
		d.work.Starts = append(d.work.Starts, open...)
	}
	if materials.Valid {
		if err := json.Unmarshal([]byte(materials.String), &d.work.Materials); err != nil {
			return Selection{}, fmt.Errorf("decode material lead times: %w", err)
		}
	}
	selection.decideSeenOn = decide.seenOn
	d.rows[selection.ID] = decide
	return selection, nil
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
		decision.addOption(d.rows[selection.ID], d.work.toOrder(unorderedSelection{CaseID: selection.CaseID, Item: selection.Item, Spec: selection.Spec, Trade: selection.Trade}))
		selection.Decision = decision
	}
	for _, decision := range places {
		decision.settle()
	}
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
	if d.Trade == "" || (d.CrewStartsOn == "" && order.CrewStartsOn != "") || earlierDay(day, d.RuleDay) {
		d.Trade, d.CrewStartsOn = order.Trade, order.CrewStartsOn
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

func (s *Store) SetSelectionDecideBy(ctx context.Context, selectionID int64, input SelectionDecideByInput) error {
	var set sql.NullString
	if input.DecideBy != nil {
		set = sql.NullString{String: *input.DecideBy, Valid: true}
		if _, err := time.Parse(time.DateOnly, set.String); set.String != "" && err != nil {
			return fmt.Errorf("%w: decide-by date must be a date", ErrInvalid)
		}
	}
	return s.inTx(ctx, func(tx *Tx) error {
		caseID, err := unansweredSelectionCase(ctx, tx, selectionID)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE material_selections s SET decide_by_set = ? WHERE s.status = ? AND EXISTS (SELECT 1 FROM material_selections other WHERE `+selectionSamePlace+` AND other.id = ?)`,
			set, SelectionDraft, selectionID); err != nil {
			return fmt.Errorf("set when a selection must be decided: %w", err)
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}
