package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxMoveInOwn      = 10
	maxMoveInNameRune = 30
	moveInOwnPrefix   = "own-"
	shownMoveInPlan   = `{"shown":true}`
)

type MoveInEdit struct {
	On     string `json:"on,omitempty"`
	Hidden bool   `json:"hidden,omitempty"`
}

type MoveInOwn struct {
	Key  string `json:"key"`
	Name string `json:"name"`
	On   string `json:"on,omitempty"`
}

type MoveInTold struct {
	On        string `json:"on"`
	Was       string `json:"was,omitempty"`
	ChangedOn string `json:"changedOn,omitempty"`
}

type MoveInPlan struct {
	Shown bool                             `json:"shown"`
	Edits map[domain.MoveInKind]MoveInEdit `json:"edits,omitempty"`
	Own   []MoveInOwn                      `json:"own,omitempty"`
	Made  int                              `json:"made,omitempty"`
	Told  map[string]MoveInTold            `json:"told,omitempty"`

	Arranging      MoveInArrangements `json:"arranging,omitzero"`
	DepositTracked bool               `json:"-"`
}

func depositTrackedOf(cases string) string {
	return `EXISTS(SELECT 1 FROM case_deposits WHERE case_id = ` + cases + `.id)`
}

type MoveInShownInput struct {
	Shown bool `json:"shown"`
}

type MoveInItemInput struct {
	Name   string `json:"name"`
	On     string `json:"on"`
	Hidden bool   `json:"hidden"`
}

type MoveInDays struct {
	CaseID int64
	On     map[string]string
}

func parseMoveInPlan(encoded string) (MoveInPlan, error) {
	plan := MoveInPlan{}
	if encoded != "" {
		if err := json.Unmarshal([]byte(encoded), &plan); err != nil {
			return MoveInPlan{}, fmt.Errorf("decode the move-in plan: %w", err)
		}
	}
	return plan, nil
}

func (plan MoveInPlan) Fixed() map[domain.MoveInKind]string {
	fixed := map[domain.MoveInKind]string{}
	for kind, edit := range plan.Edits {
		fixed[kind] = edit.On
	}
	return fixed
}

func (plan MoveInPlan) ToldBefore(key, on, today string) string {
	told := plan.Told[key]
	if told.On != on {
		return told.On
	}
	if told.recently(today) {
		return told.Was
	}
	return ""
}

func (told MoveInTold) recently(today string) bool {
	changed, err := time.Parse(time.DateOnly, told.ChangedOn)
	return err == nil && today <= changed.AddDate(0, 0, clientNewsDays).Format(time.DateOnly)
}

func (told MoveInTold) next(on, today string) MoveInTold {
	if told.On == "" || told.On == on {
		return MoveInTold{On: on, Was: told.Was, ChangedOn: told.ChangedOn}
	}
	was := told.On
	if told.Was != "" && told.recently(today) {
		was = told.Was
	}
	if was == on {
		return MoveInTold{On: on}
	}
	return MoveInTold{On: on, Was: was, ChangedOn: today}
}

func (plan MoveInPlan) untold(on map[string]string) bool {
	for key, day := range on {
		if day != "" && plan.Told[key].On != day {
			return true
		}
	}
	return false
}

func (plan MoveInPlan) UntoldDays(caseID int64, on map[string]string) *MoveInDays {
	if !plan.untold(on) {
		return nil
	}
	return &MoveInDays{CaseID: caseID, On: on}
}

func (plan *MoveInPlan) tell(on map[string]string, today string) {
	if plan.Told == nil {
		plan.Told = map[string]MoveInTold{}
	}
	for key, day := range on {
		if day != "" {
			plan.Told[key] = plan.Told[key].next(day, today)
		}
	}
}

func (input MoveInItemInput) checked(own bool) (MoveInItemInput, error) {
	input.Name = strings.Join(strings.Fields(input.Name), " ")
	if own && (input.Name == "" || tooLong(input.Name, maxMoveInNameRune)) {
		return input, fmt.Errorf("%w: a move-in item needs a short name", ErrInvalid)
	}
	if input.On != "" {
		if _, err := time.Parse(time.DateOnly, input.On); err != nil {
			return input, fmt.Errorf("%w: the day must be a date", ErrInvalid)
		}
	}
	return input, nil
}

func (s *Store) MoveInPlan(ctx context.Context, caseID int64) (MoveInPlan, error) {
	var encoded string
	var depositTracked bool
	if err := s.db.QueryRowContext(ctx, `SELECT move_in_plan, `+depositTrackedOf("cases")+` FROM cases WHERE id = ?`, caseID).Scan(&encoded, &depositTracked); err != nil {
		return MoveInPlan{}, notFoundIfNoRows(err)
	}
	plan, err := parseMoveInPlan(encoded)
	plan.DepositTracked = depositTracked
	return plan, err
}

type MoveInRecord struct {
	Case        Case
	Schedule    []CrewAssignment
	Scope       ConstructionScope
	ClientItems []ClientItem
	Plan        MoveInPlan
}

func (s *Store) MoveInRecords(ctx context.Context, caseIDs []int64) (map[int64]MoveInRecord, error) {
	records := map[int64]MoveInRecord{}
	var schedule []CrewAssignment
	items := byCase[ClientItem]{}
	err := s.Together(ctx,
		func(ctx context.Context) error {
			return eachRow(ctx, s.db, "move-in plans of cases", `SELECT `+caseColumns+`, move_in_plan, CAST(`+constructionWorkOf("cases")+` AS TEXT) FROM cases WHERE id = ANY(?)`, []any{caseIDs}, func(row rowScanner) error {
				var encoded, work string
				c, err := scanCase(row, &encoded, &work)
				if err != nil {
					return err
				}
				record := MoveInRecord{Case: c}
				if record.Plan, err = parseMoveInPlan(encoded); err != nil {
					return err
				}
				record.Scope, err = decodeConstructionScope(work)
				records[c.ID] = record
				return err
			})
		},
		readInto(&schedule, func(ctx context.Context) ([]CrewAssignment, error) { return s.AssignmentsOfCases(ctx, caseIDs) }),
		readInto(&items, func(ctx context.Context) (byCase[ClientItem], error) {
			return s.listClientItems(ctx, someCases(caseIDs))
		}))
	visits := groupByCase(schedule, func(visit CrewAssignment) int64 { return visit.CaseID })
	for id, record := range records {
		record.Schedule, record.ClientItems = visits.of(id), items.of(id)
		records[id] = record
	}
	return records, err
}

func (s *Store) changeMoveInPlan(ctx context.Context, caseID int64, change func(*MoveInPlan) error) error {
	return s.inTx(ctx, func(tx *Tx) error {
		var encoded string
		if err := tx.QueryRowContext(ctx, `SELECT move_in_plan FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&encoded); err != nil {
			return notFoundIfNoRows(err)
		}
		plan, err := parseMoveInPlan(encoded)
		if err != nil {
			return err
		}
		if err := change(&plan); err != nil {
			return err
		}
		saved, err := json.Marshal(plan)
		if err != nil {
			return fmt.Errorf("encode the move-in plan: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE cases SET move_in_plan = ? WHERE id = ?`, string(saved), caseID); err != nil {
			return fmt.Errorf("save the move-in plan: %w", err)
		}
		return nil
	})
}

func (s *Store) SetMoveInShown(ctx context.Context, caseID int64, input MoveInShownInput) error {
	return s.changeMoveInPlan(ctx, caseID, func(plan *MoveInPlan) error {
		plan.Shown = input.Shown
		return nil
	})
}

func (s *Store) AddMoveInItem(ctx context.Context, caseID int64, input MoveInItemInput) error {
	input, err := input.checked(true)
	if err != nil {
		return err
	}
	return s.changeMoveInPlan(ctx, caseID, func(plan *MoveInPlan) error {
		if len(plan.Own) >= maxMoveInOwn {
			return fmt.Errorf("%w: too many move-in items", ErrInvalid)
		}
		plan.Made++
		plan.Own = append(plan.Own, MoveInOwn{Key: moveInOwnPrefix + strconv.Itoa(plan.Made), Name: input.Name, On: input.On})
		return nil
	})
}

func (s *Store) ChangeMoveInItem(ctx context.Context, caseID int64, key string, input MoveInItemInput) error {
	own := strings.HasPrefix(key, moveInOwnPrefix)
	input, err := input.checked(own)
	if err != nil {
		return err
	}
	return s.changeMoveInPlan(ctx, caseID, func(plan *MoveInPlan) error {
		if own {
			index := slices.IndexFunc(plan.Own, func(item MoveInOwn) bool { return item.Key == key })
			if index < 0 {
				return ErrNotFound
			}
			plan.Own[index].Name, plan.Own[index].On = input.Name, input.On
			return nil
		}
		kind := domain.MoveInKind(key)
		if !slices.Contains(domain.MoveInKinds(), kind) {
			return ErrNotFound
		}
		if plan.Edits == nil {
			plan.Edits = map[domain.MoveInKind]MoveInEdit{}
		}
		plan.Edits[kind] = MoveInEdit{On: input.On, Hidden: input.Hidden}
		return nil
	})
}

func (s *Store) DropMoveInItem(ctx context.Context, caseID int64, key string) error {
	return s.changeMoveInPlan(ctx, caseID, func(plan *MoveInPlan) error {
		kept := slices.DeleteFunc(slices.Clone(plan.Own), func(item MoveInOwn) bool { return item.Key == key })
		if len(kept) == len(plan.Own) {
			return ErrNotFound
		}
		plan.Own = kept
		delete(plan.Told, key)
		return nil
	})
}

func (s *Store) RecordMoveInSeen(ctx context.Context, days *MoveInDays) error {
	if days == nil {
		return nil
	}
	return s.changeMoveInPlan(ctx, days.CaseID, func(plan *MoveInPlan) error {
		plan.tell(days.On, s.today())
		return nil
	})
}

func (s *Store) RecordMoveInTold(ctx context.Context, caseID int64, on map[string]string) error {
	return s.changeMoveInPlan(ctx, caseID, func(plan *MoveInPlan) error {
		plan.Shown = true
		plan.tell(on, s.today())
		return nil
	})
}
