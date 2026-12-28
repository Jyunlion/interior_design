package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxNoticePlace   = 30
	maxNoticeContact = 30
	maxNoticeTrades  = 60
	maxNoticeTrade   = 200
	maxNoisyDays     = 365
)

type NeighborNoticeWords struct {
	Place        *string `json:"place"`
	ContactName  *string `json:"contactName"`
	ContactPhone *string `json:"contactPhone"`
}

type NeighborNoticeNoise struct {
	Trade string `json:"trade"`
	On    bool   `json:"on"`
	Days  int    `json:"days"`
}

type NeighborNoticeInput struct {
	NeighborNoticeWords
	Noise []NeighborNoticeNoise `json:"noise"`
}

type NeighborNoticeGivenInput struct {
	Key  string `json:"key"`
	Kept bool   `json:"kept"`
}

type NeighborNoticeGiven struct {
	On    string             `json:"on"`
	Facts domain.NoticeFacts `json:"facts"`
}

type NeighborNoticePlan struct {
	NeighborNoticeWords
	Noise map[string]domain.NoiseChoice `json:"noise,omitempty"`
	Given *NeighborNoticeGiven          `json:"given,omitempty"`
}

type NeighborNoticeFacts struct {
	domain.NoticeFacts
	Noise   []domain.NoisyTrade
	Changes []domain.NoticeChange
}

func parseNeighborNotice(encoded string) (NeighborNoticePlan, error) {
	var plan NeighborNoticePlan
	if encoded != "" {
		if err := json.Unmarshal([]byte(encoded), &plan); err != nil {
			return plan, fmt.Errorf("decode the neighbour notice: %w", err)
		}
	}
	return plan, nil
}

func NoticeVisits(schedule []CrewAssignment) []domain.NoticeVisit {
	visits := make([]domain.NoticeVisit, 0, len(schedule))
	for _, visit := range schedule {
		if visit.CalledOffAt == nil {
			visits = append(visits, domain.NoticeVisit{Trade: visit.Trade, StartsOn: visit.StartsOn, EndsOn: visit.EndsOn, SundayWork: visit.SundayWork, Done: visit.DoneAt != nil})
		}
	}
	return visits
}

func PublicWorkHours(c Case) string {
	lines := domain.WallLines(c.WorkHours, domain.WallClientInfo{Name: c.ClientName, Phone: c.ClientPhone})
	if slices.ContainsFunc(lines, func(line domain.WallLine) bool { return line.Private != domain.WallPublic }) {
		return ""
	}
	return c.WorkHours
}

func (plan NeighborNoticePlan) FactsFor(c Case, calendar domain.WorkCalendar, visits []domain.NoticeVisit, today string) NeighborNoticeFacts {
	noise := domain.NoisyTrades(calendar, visits, plan.Noise, today)
	facts := NeighborNoticeFacts{Noise: noise, Changes: []domain.NoticeChange{},
		NoticeFacts: domain.NoticeFactsOf(calendar, visits, noise, c.FinishOn, PublicWorkHours(c))}
	if plan.Given != nil {
		facts.Changes = facts.ChangedFrom(plan.Given.Facts, calendar, today)
	}
	return facts
}

func (input NeighborNoticeInput) normalized(client domain.WallClientInfo) (NeighborNoticeInput, error) {
	for _, field := range []struct {
		text      *string
		limit     int
		withPhone bool
	}{{input.Place, maxNoticePlace, false}, {input.ContactName, maxNoticeContact, false}, {input.ContactPhone, maxNoticeContact, true}} {
		if field.text == nil {
			continue
		}
		*field.text = strings.Join(strings.Fields(*field.text), " ")
		switch {
		case tooLong(*field.text, field.limit):
			return input, fmt.Errorf("%w: a neighbour notice field is too long", ErrInvalid)
		case client.NamedIn(*field.text):
			return input, fmt.Errorf("%w: the neighbour notice names the client", ErrInvalid)
		case !field.withPhone && domain.HasMobile(*field.text):
			return input, fmt.Errorf("%w: the neighbour notice has a phone number outside the contact", ErrInvalid)
		}
	}
	if len(input.Noise) > maxNoticeTrades {
		return input, fmt.Errorf("%w: too many noisy trades", ErrInvalid)
	}
	for _, choice := range input.Noise {
		if choice.Trade == "" || tooLong(choice.Trade, maxNoticeTrade) || choice.Days < 0 || choice.Days > maxNoisyDays {
			return input, fmt.Errorf("%w: unknown noisy trade", ErrInvalid)
		}
	}
	return input, nil
}

func (s *Store) NeighborNotice(ctx context.Context, caseID int64) (NeighborNoticePlan, error) {
	var encoded string
	if err := s.db.QueryRowContext(ctx, `SELECT neighbor_notice FROM cases WHERE id = ?`, caseID).Scan(&encoded); err != nil {
		return NeighborNoticePlan{}, notFoundIfNoRows(err)
	}
	return parseNeighborNotice(encoded)
}

func (s *Store) changeNeighborNotice(ctx context.Context, caseID int64, change func(*NeighborNoticePlan) error) error {
	return s.inTx(ctx, func(tx *Tx) error {
		var encoded string
		if err := tx.QueryRowContext(ctx, `SELECT neighbor_notice FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&encoded); err != nil {
			return notFoundIfNoRows(err)
		}
		plan, err := parseNeighborNotice(encoded)
		if err != nil {
			return err
		}
		if err := change(&plan); err != nil {
			return err
		}
		saved, err := json.Marshal(plan)
		if err != nil {
			return fmt.Errorf("encode the neighbour notice: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE cases SET neighbor_notice = ? WHERE id = ?`, string(saved), caseID); err != nil {
			return fmt.Errorf("save the neighbour notice: %w", err)
		}
		return nil
	})
}

type NeighborNoticeUsual struct {
	Place, ContactName, ContactPhone string
}

func (words *NeighborNoticeWords) choose(chosen NeighborNoticeWords, usual NeighborNoticeUsual) {
	for _, field := range []struct {
		kept   **string
		chosen *string
		usual  string
	}{{&words.Place, chosen.Place, usual.Place}, {&words.ContactName, chosen.ContactName, usual.ContactName}, {&words.ContactPhone, chosen.ContactPhone, usual.ContactPhone}} {
		switch {
		case field.chosen == nil:
		case *field.chosen == field.usual:
			*field.kept = nil
		default:
			*field.kept = field.chosen
		}
	}
}

func (s *Store) ChooseNeighborNotice(ctx context.Context, c Case, input NeighborNoticeInput, usual NeighborNoticeUsual) error {
	input, err := input.normalized(domain.WallClientInfo{Name: c.ClientName, Phone: c.ClientPhone})
	if err != nil {
		return err
	}
	return s.changeNeighborNotice(ctx, c.ID, func(plan *NeighborNoticePlan) error {
		plan.choose(input.NeighborNoticeWords, usual)
		if plan.Noise == nil {
			plan.Noise = map[string]domain.NoiseChoice{}
		}
		for _, choice := range input.Noise {
			key, chosen := domain.TradeKey(choice.Trade), domain.NoiseChoice{On: choice.On, Days: choice.Days}
			if chosen == domain.UsualNoise(choice.Trade) {
				delete(plan.Noise, key)
			} else {
				plan.Noise[key] = chosen
			}
		}
		return nil
	})
}

func (s *Store) GiveNeighborNotice(ctx context.Context, caseID int64, facts domain.NoticeFacts, kept bool) error {
	return s.changeNeighborNotice(ctx, caseID, func(plan *NeighborNoticePlan) error {
		given := NeighborNoticeGiven{On: s.today(), Facts: facts}
		if kept && plan.Given != nil {
			given.On = plan.Given.On
		}
		plan.Given = &given
		return nil
	})
}

const givenNoticeColumn = `
	CASE WHEN archived_at IS NULL AND accepted_at IS NULL AND neighbor_notice LIKE '%"given"%' THEN json_build_object('plan', neighbor_notice, 'visits',
		(SELECT json_agg(json_build_object('trade', na.trade, 'startsOn', na.starts_on, 'endsOn', na.ends_on, 'sundayWork', na.sunday_work, 'done', na.done_at IS NOT NULL) ORDER BY na.starts_on, na.id)
		 FROM ` + siteVisits + ` na WHERE na.case_id = cases.id)) END`

func neighborNoticeOutdated(raw sql.NullString, c Case, today string) (bool, error) {
	if !raw.Valid {
		return false, nil
	}
	var given struct {
		Plan   string               `json:"plan"`
		Visits []domain.NoticeVisit `json:"visits"`
	}
	if err := json.Unmarshal([]byte(raw.String), &given); err != nil {
		return false, fmt.Errorf("decode the given neighbour notice: %w", err)
	}
	plan, err := parseNeighborNotice(given.Plan)
	if err != nil {
		return false, err
	}
	return len(plan.FactsFor(c, c.Calendar(), given.Visits, today).Changes) > 0, nil
}
