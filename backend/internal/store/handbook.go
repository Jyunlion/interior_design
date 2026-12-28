package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

type HandbookAudience string

const (
	HandbookForClient HandbookAudience = "client"
	HandbookForCrew   HandbookAudience = "crew"
)

const (
	maxHandbookRooms     = 200
	maxHandbookRoomRunes = 60
	maxHandbookContent   = 64
)

var handbookParts = []string{"photos", "materials", "cabinets", "doors", "aircons", "lights", "outlets", "furnishings", "sizes"}

type HandbookChoices struct {
	HiddenParts []string `json:"hiddenParts"`
	HiddenRooms []string `json:"hiddenRooms"`
	WithOpen    bool     `json:"withOpen"`
	WithNeeds   bool     `json:"withNeeds"`
}

type HandbookChoicesInput struct {
	Audience    HandbookAudience `json:"audience"`
	HiddenParts []string         `json:"hiddenParts"`
	HiddenRooms []string         `json:"hiddenRooms"`
	WithOpen    bool             `json:"withOpen"`
	WithNeeds   bool             `json:"withNeeds"`
}

type HandbookIssueInput struct {
	Content string `json:"content"`
}

type handbookPlan struct {
	Client   HandbookChoices `json:"client"`
	Crew     HandbookChoices `json:"crew"`
	Version  int             `json:"version"`
	Content  string          `json:"content"`
	IssuedOn string          `json:"issuedOn"`
}

type Handbook struct {
	CoverPhotoID int64 `json:"coverPhotoId,omitempty"`
	handbookPlan
}

func parseHandbookPlan(encoded string) (handbookPlan, error) {
	var plan handbookPlan
	if encoded != "" {
		if err := json.Unmarshal([]byte(encoded), &plan); err != nil {
			return plan, fmt.Errorf("decode the handbook plan: %w", err)
		}
	}
	for _, choices := range []*HandbookChoices{&plan.Client, &plan.Crew} {
		choices.HiddenParts, choices.HiddenRooms = nonNil(choices.HiddenParts), nonNil(choices.HiddenRooms)
	}
	return plan, nil
}

func (input HandbookChoicesInput) normalized() (HandbookChoicesInput, error) {
	if input.Audience != HandbookForClient && input.Audience != HandbookForCrew {
		return input, fmt.Errorf("%w: unknown handbook reader", ErrInvalid)
	}
	if len(input.HiddenParts) > maxHandbookRooms || len(input.HiddenRooms) > maxHandbookRooms {
		return input, fmt.Errorf("%w: too many handbook choices", ErrInvalid)
	}
	parts, rooms := []string{}, []string{}
	for _, part := range input.HiddenParts {
		if !slices.Contains(handbookParts, part) {
			return input, fmt.Errorf("%w: unknown handbook part", ErrInvalid)
		}
		if !slices.Contains(parts, part) {
			parts = append(parts, part)
		}
	}
	for _, room := range input.HiddenRooms {
		room = strings.TrimSpace(room)
		if tooLong(room, maxHandbookRoomRunes) {
			return input, fmt.Errorf("%w: a handbook room name is too long", ErrInvalid)
		}
		if room != "" && !slices.Contains(rooms, room) {
			rooms = append(rooms, room)
		}
	}
	input.HiddenParts, input.HiddenRooms, input.WithNeeds = parts, rooms, input.WithNeeds && input.Audience == HandbookForClient
	return input, nil
}

func (s *Store) Handbook(ctx context.Context, caseID int64) (Handbook, error) {
	var encoded string
	var book Handbook
	if err := s.db.QueryRowContext(ctx, `SELECT handbook, `+coverPhotoColumn+` FROM cases WHERE id = ?`, caseID).Scan(&encoded, &book.CoverPhotoID); err != nil {
		return Handbook{}, notFoundIfNoRows(err)
	}
	plan, err := parseHandbookPlan(encoded)
	book.handbookPlan = plan
	return book, err
}

func (s *Store) changeHandbook(ctx context.Context, caseID int64, change func(*handbookPlan)) (Handbook, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		var encoded string
		if err := tx.QueryRowContext(ctx, `SELECT handbook FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&encoded); err != nil {
			return notFoundIfNoRows(err)
		}
		plan, err := parseHandbookPlan(encoded)
		if err != nil {
			return err
		}
		change(&plan)
		saved, err := json.Marshal(plan)
		if err != nil {
			return fmt.Errorf("encode the handbook plan: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE cases SET handbook = ? WHERE id = ?`, string(saved), caseID); err != nil {
			return fmt.Errorf("save the handbook plan: %w", err)
		}
		return nil
	})
	if err != nil {
		return Handbook{}, err
	}
	return s.Handbook(ctx, caseID)
}

func (s *Store) ChooseHandbook(ctx context.Context, caseID int64, input HandbookChoicesInput) (Handbook, error) {
	input, err := input.normalized()
	if err != nil {
		return Handbook{}, err
	}
	return s.changeHandbook(ctx, caseID, func(plan *handbookPlan) {
		choices := HandbookChoices{HiddenParts: input.HiddenParts, HiddenRooms: input.HiddenRooms, WithOpen: input.WithOpen, WithNeeds: input.WithNeeds}
		if input.Audience == HandbookForCrew {
			plan.Crew = choices
		} else {
			plan.Client = choices
		}
	})
}

func (s *Store) IssueHandbook(ctx context.Context, caseID int64, input HandbookIssueInput) (Handbook, error) {
	content := strings.TrimSpace(input.Content)
	if content == "" || tooLong(content, maxHandbookContent) {
		return Handbook{}, fmt.Errorf("%w: a handbook needs its content key", ErrInvalid)
	}
	return s.changeHandbook(ctx, caseID, func(plan *handbookPlan) {
		if plan.Content != content {
			plan.Version, plan.Content, plan.IssuedOn = plan.Version+1, content, s.today()
		}
	})
}
