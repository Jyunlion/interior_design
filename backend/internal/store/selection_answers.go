package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
)

const maxSelectionCommentRunes = 500

type SelectionReply struct {
	SelectionID int64  `json:"selectionId"`
	None        bool   `json:"none"`
	Comment     string `json:"comment"`
}

type SelectionAnswers struct {
	Choices    []int64
	Replies    []SelectionReply
	PriceTotal *int64
}

func (answers SelectionAnswers) shownPriceTotal() int64 {
	if answers.PriceTotal == nil {
		return 0
	}
	return *answers.PriceTotal
}

type selectionOption struct {
	id         int64
	group      string
	priceDelta int64
}

type answeredSelection struct {
	selectionOption
	comment string
}

type selectionOutcome struct {
	confirmed []answeredSelection
	declined  []selectionOption
	rejected  []answeredSelection
}

func (s *Store) ConfirmSelections(ctx context.Context, caseID int64, by Requester, answers SelectionAnswers) error {
	name, err := signerName(by.Name)
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		drafts, err := draftSelectionOptions(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if len(drafts) == 0 {
			return fmt.Errorf("%w: no selections are waiting for confirmation", ErrWrongState)
		}
		outcome, err := resolveSelectionAnswers(drafts, answers)
		if err != nil {
			return err
		}
		now := s.timestamp()
		for _, answer := range outcome.confirmed {
			if _, err := tx.ExecContext(ctx,
				`UPDATE material_selections SET status = ?, confirmed_at = ?, confirmed_by = ?, confirmed_ip = ?, confirmed_user_agent = ?, client_comment = ? WHERE id = ?`,
				SelectionConfirmed, now, name, by.IP, by.UserAgent, answer.comment, answer.id); err != nil {
				return fmt.Errorf("confirm selection: %w", err)
			}
		}
		for _, option := range outcome.declined {
			if _, err := tx.ExecContext(ctx, `UPDATE material_selections SET status = ? WHERE id = ?`, SelectionDeclined, option.id); err != nil {
				return fmt.Errorf("decline selection: %w", err)
			}
		}
		for _, answer := range outcome.rejected {
			if _, err := tx.ExecContext(ctx, `UPDATE material_selections SET status = ?, rejected_at = ?, rejected_by = ?, client_comment = ? WHERE id = ?`,
				SelectionRejected, now, name, answer.comment, answer.id); err != nil {
				return fmt.Errorf("reject selection: %w", err)
			}
		}
		if err := clearSelectionsReminder(ctx, tx, caseID); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
}

func draftSelectionOptions(ctx context.Context, tx *Tx, caseID int64) ([]selectionOption, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT id, location, item, price_delta FROM material_selections WHERE case_id = ? AND status = ? ORDER BY id FOR UPDATE`, caseID, SelectionDraft)
	if err != nil {
		return nil, fmt.Errorf("list draft selections: %w", err)
	}
	defer func() { _ = rows.Close() }()
	options := []selectionOption{}
	for rows.Next() {
		var option selectionOption
		var location, item string
		var priceDelta sql.NullInt64
		if err := rows.Scan(&option.id, &location, &item, &priceDelta); err != nil {
			return nil, fmt.Errorf("scan draft selection: %w", err)
		}
		option.group = location + "\x00" + item
		option.priceDelta = priceDelta.Int64
		options = append(options, option)
	}
	return options, rows.Err()
}

func resolveSelectionAnswers(drafts []selectionOption, answers SelectionAnswers) (selectionOutcome, error) {
	replies, err := selectionRepliesByGroup(drafts, answers.Replies)
	if err != nil {
		return selectionOutcome{}, err
	}
	picked := map[int64]bool{}
	for _, id := range answers.Choices {
		picked[id] = true
	}
	groups, order := map[string][]selectionOption{}, []string{}
	for _, draft := range drafts {
		if _, seen := groups[draft.group]; !seen {
			order = append(order, draft.group)
		}
		groups[draft.group] = append(groups[draft.group], draft)
	}
	outcome := selectionOutcome{}
	used, priceTotal := 0, int64(0)
	for _, group := range order {
		options := groups[group]
		reply, replied := replies[group]
		chosen, others := splitPicked(options, picked)
		used += len(chosen)
		switch {
		case !replied && len(chosen) == 0:
			continue
		case reply.None && len(chosen) == 0:
			for _, option := range options {
				outcome.rejected = append(outcome.rejected, answeredSelection{selectionOption: option, comment: reply.Comment})
			}
			continue
		case !reply.None && len(chosen) == 1:
		default:
			return selectionOutcome{}, errOneOptionPerItem()
		}
		priceTotal += chosen[0].priceDelta
		outcome.confirmed = append(outcome.confirmed, answeredSelection{selectionOption: chosen[0], comment: reply.Comment})
		outcome.declined = append(outcome.declined, others...)
	}
	if used != len(picked) {
		return selectionOutcome{}, errSelectionsChanged()
	}
	if len(outcome.confirmed)+len(outcome.rejected) == 0 {
		return selectionOutcome{}, fmt.Errorf("%w: answer at least one item", ErrInvalid)
	}
	if answers.shownPriceTotal() != priceTotal {
		return selectionOutcome{}, errSelectionsChanged()
	}
	return outcome, nil
}

func selectionRepliesByGroup(drafts []selectionOption, replies []SelectionReply) (map[string]SelectionReply, error) {
	groupOf := map[int64]string{}
	for _, draft := range drafts {
		groupOf[draft.id] = draft.group
	}
	byGroup := map[string]SelectionReply{}
	for _, reply := range replies {
		reply.Comment = strings.TrimSpace(reply.Comment)
		if tooLong(reply.Comment, maxSelectionCommentRunes) {
			return nil, fmt.Errorf("%w: selection comment is too long", ErrInvalid)
		}
		group, known := groupOf[reply.SelectionID]
		if !known {
			return nil, errSelectionsChanged()
		}
		if _, repeated := byGroup[group]; repeated {
			return nil, errOneOptionPerItem()
		}
		byGroup[group] = reply
	}
	return byGroup, nil
}

func splitPicked(options []selectionOption, picked map[int64]bool) (chosen, others []selectionOption) {
	for _, option := range options {
		if picked[option.id] {
			chosen = append(chosen, option)
		} else {
			others = append(others, option)
		}
	}
	return chosen, others
}

func errOneOptionPerItem() error {
	return fmt.Errorf("%w: choose exactly one option for each item", ErrInvalid)
}

func errSelectionsChanged() error {
	return fmt.Errorf("%w: selections changed since the client opened them", ErrWrongState)
}
