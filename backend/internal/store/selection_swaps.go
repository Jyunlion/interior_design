package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type SwapCrewState string

const (
	SwapCrewSeen      SwapCrewState = "seen"
	SwapCrewConfirmed SwapCrewState = "confirmed"
	SwapCrewStarted   SwapCrewState = "started"
	SwapCrewDone      SwapCrewState = "done"
)

type SwapCrew struct {
	ID       int64         `json:"id"`
	Trade    string        `json:"trade"`
	CrewName string        `json:"crewName"`
	StartsOn string        `json:"startsOn"`
	State    SwapCrewState `json:"state"`
	Token    string        `json:"token,omitempty"`
}

type SelectionSwap struct {
	QuantityMilli int64      `json:"quantityMilli"`
	Unit          string     `json:"unit"`
	Crews         []SwapCrew `json:"crews"`
}

var selectionBeingChanged = `EXISTS (SELECT 1 FROM material_selections newer WHERE ` + samePlace("newer", "s") + `
	AND newer.status = '` + string(SelectionDraft) + `')`

func coveringSelectionOf(selection, column string) string {
	return `(CASE WHEN ` + selection + `.confirmed_at IS NOT NULL THEN (SELECT ` + column + strings.ReplaceAll(` FROM material_selections earlier
		WHERE `+samePlace("earlier", "@")+` AND earlier.status = '`+string(SelectionConfirmed)+`'
			AND (earlier.confirmed_at, earlier.id) < (@.confirmed_at, @.id)
			AND (earlier.price_settled_at IS NOT NULL OR EXISTS (SELECT 1 FROM change_orders billed WHERE billed.id = earlier.change_order_id AND billed.status <> '`+string(ChangeOrderRejected)+`'))
		ORDER BY earlier.confirmed_at DESC, earlier.id DESC LIMIT 1) END)`, "@", selection)
}

func coveredPriceOf(selection string) string {
	return `(CASE WHEN ` + clientBuysOf(selection) + ` THEN COALESCE(` + selection + `.price_delta, 0) ELSE COALESCE(` + coveringSelectionOf(selection, `earlier.price_delta`) + `, 0) END)`
}

func coveredPriceUnsignedOf(selection string) string {
	return `(COALESCE(` + coveringSelectionOf(selection, `earlier.price_settled_at IS NULL AND NOT EXISTS (SELECT 1 FROM change_orders signed WHERE signed.id = earlier.change_order_id AND signed.status = '`+string(ChangeOrderApproved)+`')`) + `, FALSE) AND NOT ` + clientBuysOf(selection) + `)`
}

func markReplacedSpecs(selections []Selection) {
	for i := range selections {
		var before *Selection
		for j := range selections {
			earlier := &selections[j]
			if i == j || earlier.Status != SelectionConfirmed || selections[i].Status != SelectionConfirmed || earlier.place() != selections[i].place() ||
				!answeredAfter(&selections[i], earlier, selections[i].ConfirmedAt, earlier.ConfirmedAt) {
				continue
			}
			if before == nil || answeredAfter(earlier, before, earlier.ConfirmedAt, before.ConfirmedAt) {
				before = earlier
			}
		}
		if before != nil {
			selections[i].replacedSpec = before.Spec
		}
	}
}

func (s *Store) SelectionSwap(ctx context.Context, id int64) (SelectionSwap, error) {
	selection, err := s.GetSelection(ctx, id)
	if err != nil {
		return SelectionSwap{}, err
	}
	if selection.Status != SelectionConfirmed {
		return SelectionSwap{}, fmt.Errorf("%w: only a decided selection can be swapped", ErrWrongState)
	}
	swap := SelectionSwap{QuantityMilli: selection.QuantityMilli, Unit: selection.Unit}
	err = s.Together(ctx,
		func(ctx context.Context) (err error) {
			swap.Crews, err = s.crewsRelyingOn(ctx, selection)
			return err
		},
		func(ctx context.Context) error {
			if swap.QuantityMilli > 0 {
				return nil
			}
			line, err := s.agreedLineOf(ctx, selection)
			swap.QuantityMilli, swap.Unit = line.QuantityMilli, line.Unit
			return err
		})
	return swap, err
}

func (s *Store) crewsRelyingOn(ctx context.Context, selection Selection) ([]SwapCrew, error) {
	crews, today := []SwapCrew{}, s.today()
	err := eachRow(ctx, s.db, "crews relying on a selection",
		`SELECT a.id, a.trade, a.crew_name, CAST(`+crewEntryDayOf("a")+` AS TEXT), a.confirmed_at, a.done_at, COALESCE(l.token, ''), l.last_opened_at
		 FROM `+siteVisits+` a LEFT JOIN LATERAL (SELECT token, last_opened_at FROM share_links
			WHERE kind = ? AND target_id = a.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) l ON TRUE
		 WHERE a.case_id = ? ORDER BY a.starts_on, a.id`, []any{ShareCrew, selection.CaseID},
		func(row rowScanner) error {
			var crew SwapCrew
			var confirmedAt, doneAt, openedAt sql.NullString
			if err := row.Scan(&crew.ID, &crew.Trade, &crew.CrewName, scanEntryDay(&crew.StartsOn), &confirmedAt, &doneAt, &crew.Token, &openedAt); err != nil {
				return err
			}
			if domain.SameTrade(crew.Trade, selection.Trade) {
				crew.State = crew.stateSince(*selection.ConfirmedAt, today, parseTime(confirmedAt), parseTime(doneAt), parseTime(openedAt))
			}
			if crew.State != "" {
				crews = append(crews, crew)
			}
			return nil
		})
	return crews, err
}

func (crew SwapCrew) stateSince(decidedAt time.Time, today string, confirmedAt, doneAt, openedAt *time.Time) SwapCrewState {
	since := func(at *time.Time) bool { return at != nil && !at.Before(decidedAt) }
	switch {
	case doneAt != nil && !since(doneAt):
		return ""
	case doneAt != nil:
		return SwapCrewDone
	case crew.StartsOn <= today:
		return SwapCrewStarted
	case since(confirmedAt):
		return SwapCrewConfirmed
	case since(openedAt):
		return SwapCrewSeen
	}
	return ""
}

func (s *Store) agreedLineOf(ctx context.Context, selection Selection) (domain.LineItem, error) {
	matching := []domain.LineItem{}
	err := eachRow(ctx, s.db, "agreed lines of a selection",
		`SELECT li.trade, li.name, li.unit, li.quantity_milli, li.space FROM line_items li JOIN quotes q ON li.owner_kind = ? AND li.owner_id = q.id
		 WHERE q.case_id = ? AND q.status = ? AND li.quantity_milli > 0 ORDER BY li.id`, []any{ownerQuote, selection.CaseID, QuoteConfirmed},
		func(row rowScanner) error {
			var line domain.LineItem
			if err := row.Scan(&line.Trade, &line.Name, &line.Unit, &line.QuantityMilli, &line.Space); err != nil {
				return err
			}
			if selection.describes(line) {
				matching = append(matching, line)
			}
			return nil
		})
	if err != nil || len(matching) != 1 {
		return domain.LineItem{}, err
	}
	return matching[0], nil
}

func (s Selection) describes(line domain.LineItem) bool {
	item, name, space := foldedText(s.Item), foldedText(line.Name), foldedText(domain.ItemSpace(s.Location))
	samePlace := foldedText(line.Space) == space || line.Space == "" && strings.Contains(name, space)
	return samePlace && line.Unit != "" && line.Unit != "式" && domain.SameTrade(line.Trade, s.Trade) &&
		(strings.Contains(name, item) || strings.Contains(item, name))
}

type SelectionToPrice struct {
	ID   int64 `json:"id"`
	Owed int64 `json:"owed"`
}
