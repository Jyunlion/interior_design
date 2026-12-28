package store

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const maxArrangementDays = 180

type ArrangementEdit struct {
	DaysBefore *int `json:"daysBefore,omitempty"`
	Hidden     bool `json:"hidden,omitempty"`
}

type OwnArrangement struct {
	Key        string `json:"key"`
	Name       string `json:"name"`
	DaysBefore int    `json:"daysBefore"`
}

type DoneArrangement struct {
	On       string `json:"on"`
	MovingOn string `json:"movingOn"`
}

type MoveInArrangements struct {
	Edits map[domain.ArrangementKind]ArrangementEdit `json:"edits,omitempty"`
	Own   []OwnArrangement                           `json:"own,omitempty"`
	Made  int                                        `json:"made,omitempty"`
	Done  map[string]DoneArrangement                 `json:"done,omitempty"`
}

type ArrangementInput struct {
	Name       string `json:"name"`
	DaysBefore *int   `json:"daysBefore"`
	Hidden     bool   `json:"hidden"`
}

type ArrangementDoneInput struct {
	Key      string `json:"key"`
	Done     bool   `json:"done"`
	MovingOn string `json:"movingOn"`
}

func (input ArrangementInput) checked(own bool) (ArrangementInput, error) {
	input.Name = strings.Join(strings.Fields(input.Name), " ")
	if own && (input.Name == "" || tooLong(input.Name, maxMoveInNameRune)) {
		return input, fmt.Errorf("%w: a move-in item needs a short name", ErrInvalid)
	}
	if (own && input.DaysBefore == nil) || (input.DaysBefore != nil && (*input.DaysBefore < 0 || *input.DaysBefore > maxArrangementDays)) {
		return input, fmt.Errorf("%w: days before moving in is out of range", ErrInvalid)
	}
	return input, nil
}

func (arranging *MoveInArrangements) own(key string) *OwnArrangement {
	index := slices.IndexFunc(arranging.Own, func(item OwnArrangement) bool { return item.Key == key })
	if index < 0 {
		return nil
	}
	return &arranging.Own[index]
}

func (arranging *MoveInArrangements) listed(key string) bool {
	if arranging.own(key) != nil {
		return true
	}
	_, known := domain.ArrangementRuleOf(domain.ArrangementKind(key))
	return known && !arranging.Edits[domain.ArrangementKind(key)].Hidden
}

func (s *Store) AddArrangement(ctx context.Context, caseID int64, input ArrangementInput) error {
	input, err := input.checked(true)
	if err != nil {
		return err
	}
	return s.changeMoveInPlan(ctx, caseID, func(plan *MoveInPlan) error {
		arranging := &plan.Arranging
		if len(arranging.Own) >= maxMoveInOwn {
			return fmt.Errorf("%w: too many move-in items", ErrInvalid)
		}
		arranging.Made++
		arranging.Own = append(arranging.Own, OwnArrangement{Key: moveInOwnPrefix + strconv.Itoa(arranging.Made), Name: input.Name, DaysBefore: *input.DaysBefore})
		return nil
	})
}

func (s *Store) ChangeArrangement(ctx context.Context, caseID int64, key string, input ArrangementInput) error {
	own := strings.HasPrefix(key, moveInOwnPrefix)
	input, err := input.checked(own)
	if err != nil {
		return err
	}
	return s.changeMoveInPlan(ctx, caseID, func(plan *MoveInPlan) error {
		if own {
			item := plan.Arranging.own(key)
			if item == nil {
				return ErrNotFound
			}
			item.Name, item.DaysBefore = input.Name, *input.DaysBefore
			return nil
		}
		kind := domain.ArrangementKind(key)
		if _, known := domain.ArrangementRuleOf(kind); !known {
			return ErrNotFound
		}
		if plan.Arranging.Edits == nil {
			plan.Arranging.Edits = map[domain.ArrangementKind]ArrangementEdit{}
		}
		plan.Arranging.Edits[kind] = ArrangementEdit{DaysBefore: input.DaysBefore, Hidden: input.Hidden}
		return nil
	})
}

func (s *Store) DropArrangement(ctx context.Context, caseID int64, key string) error {
	return s.changeMoveInPlan(ctx, caseID, func(plan *MoveInPlan) error {
		if plan.Arranging.own(key) == nil {
			return ErrNotFound
		}
		plan.Arranging.Own = slices.DeleteFunc(plan.Arranging.Own, func(item OwnArrangement) bool { return item.Key == key })
		delete(plan.Arranging.Done, key)
		return nil
	})
}

func (s *Store) MarkArrangementByClient(ctx context.Context, caseID int64, input ArrangementDoneInput) error {
	if _, err := time.Parse(time.DateOnly, input.MovingOn); err != nil {
		return fmt.Errorf("%w: the moving day must be a date", ErrInvalid)
	}
	return s.changeMoveInPlan(ctx, caseID, func(plan *MoveInPlan) error {
		arranging := &plan.Arranging
		if !plan.Shown || !arranging.listed(input.Key) {
			return fmt.Errorf("%w: this arrangement is not on the list", ErrInvalid)
		}
		if !input.Done {
			delete(arranging.Done, input.Key)
			return nil
		}
		if arranging.Done == nil {
			arranging.Done = map[string]DoneArrangement{}
		}
		if arranging.Done[input.Key].MovingOn != input.MovingOn {
			arranging.Done[input.Key] = DoneArrangement{On: s.today(), MovingOn: input.MovingOn}
		}
		return nil
	})
}
