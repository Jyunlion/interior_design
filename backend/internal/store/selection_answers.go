package store

import (
	"context"
	"fmt"
	"slices"
	"strings"
)

const maxSelectionCommentRunes = 500

type SelectionReply struct {
	SelectionID int64  `json:"selectionId"`
	None        bool   `json:"none"`
	Comment     string `json:"comment"`
}

type SelectionAnswers struct {
	Choices []int64
	Replies []SelectionReply
	Seen    []string
}

type answeredSelection struct {
	id      int64
	answer  int64
	comment string
}

type selectionOutcome struct {
	confirmed []answeredSelection
	declined  []answeredSelection
	rejected  []answeredSelection
	kept      []answeredSelection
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
		items, err := draftSelectionItems(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if len(items) == 0 {
			return fmt.Errorf("%w: no selections are waiting for confirmation", ErrWrongState)
		}
		outcome, err := resolveSelectionAnswers(items, answers)
		if err != nil {
			return err
		}
		now := s.timestamp()
		for _, option := range outcome.confirmed {
			if _, err := tx.ExecContext(ctx,
				`UPDATE material_selections SET status = ?, confirmed_at = ?, confirmed_by = ?, confirmed_ip = ?, confirmed_user_agent = ?, client_comment = ?, answer_id = ? WHERE id = ?`,
				SelectionConfirmed, now, name, by.IP, by.UserAgent, option.comment, option.answer, option.id); err != nil {
				return fmt.Errorf("confirm selection: %w", err)
			}
		}
		for _, option := range outcome.declined {
			if _, err := tx.ExecContext(ctx, `UPDATE material_selections SET status = ?, answer_id = ? WHERE id = ?`, SelectionDeclined, option.answer, option.id); err != nil {
				return fmt.Errorf("decline selection: %w", err)
			}
		}
		for _, option := range outcome.rejected {
			if _, err := tx.ExecContext(ctx, `UPDATE material_selections SET status = ?, rejected_at = ?, rejected_by = ?, client_comment = ?, answer_id = ? WHERE id = ?`,
				SelectionRejected, now, name, option.comment, option.answer, option.id); err != nil {
				return fmt.Errorf("reject selection: %w", err)
			}
		}
		for _, option := range outcome.kept {
			if _, err := tx.ExecContext(ctx, `UPDATE material_selections SET status = ?, rejected_at = ?, rejected_by = ?, client_comment = ?, answer_id = ? WHERE id = ?`,
				SelectionDeclined, now, name, option.comment, option.answer, option.id); err != nil {
				return fmt.Errorf("keep the original selection: %w", err)
			}
		}
		if err := clearSelectionsReminder(ctx, tx, caseID); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
}

type draftSelectionItem struct {
	fingerprint string
	options     []int64
	changing    bool
}

func draftSelectionItems(ctx context.Context, tx *Tx, caseID int64) ([]*draftSelectionItem, error) {
	selections, err := lockSelections(ctx, tx, caseID)
	if err != nil {
		return nil, err
	}
	photos, err := photoIDsByOwner(ctx, tx, photoOwnerSelection, oneCase(caseID))
	if err != nil {
		return nil, err
	}
	for i := range selections {
		selections[i].PhotoIDs = photos[selections[i].ID]
	}
	fingerprints, places := draftFingerprints(selections), selectionProgressByPlace(selections)
	items, byPlace := []*draftSelectionItem{}, map[selectionPlace]*draftSelectionItem{}
	for _, selection := range selections {
		if selection.Status != SelectionDraft {
			continue
		}
		item := byPlace[selection.place()]
		if item == nil {
			item = &draftSelectionItem{fingerprint: fingerprints[selection.place()], changing: places[selection.place()].changing()}
			byPlace[selection.place()] = item
			items = append(items, item)
		}
		item.options = append(item.options, selection.ID)
	}
	return items, nil
}

func resolveSelectionAnswers(items []*draftSelectionItem, answers SelectionAnswers) (selectionOutcome, error) {
	outcome := selectionOutcome{}
	if len(answers.Choices)+len(answers.Replies) == 0 {
		return outcome, fmt.Errorf("%w: answer at least one item", ErrInvalid)
	}
	for i, reply := range answers.Replies {
		answers.Replies[i].Comment = strings.TrimSpace(reply.Comment)
		if tooLong(answers.Replies[i].Comment, maxSelectionCommentRunes) {
			return outcome, fmt.Errorf("%w: selection comment is too long", ErrInvalid)
		}
	}
	if len(answers.Seen) == 0 {
		return outcome, fmt.Errorf("%w: the selections page is out of date", ErrWrongState)
	}
	for _, item := range items {
		if !slices.Contains(answers.Seen, item.fingerprint) {
			continue
		}
		if err := outcome.add(item, answers); err != nil {
			return outcome, err
		}
	}
	if len(outcome.confirmed)+len(outcome.rejected)+len(outcome.kept) == 0 {
		return outcome, fmt.Errorf("%w: selections changed since the client opened them", ErrWrongState)
	}
	return outcome, nil
}

func (outcome *selectionOutcome) add(item *draftSelectionItem, answers SelectionAnswers) error {
	options := item.options
	chosen := []int64{}
	for _, id := range options {
		if slices.Contains(answers.Choices, id) {
			chosen = append(chosen, id)
		}
	}
	replies := []SelectionReply{}
	for _, reply := range answers.Replies {
		if slices.Contains(options, reply.SelectionID) {
			replies = append(replies, reply)
		}
	}
	if len(chosen)+len(replies) == 0 {
		return nil
	}
	reply := SelectionReply{}
	if len(replies) > 0 {
		reply = replies[0]
	}
	switch {
	case len(replies) > 1 || len(chosen) > 1 || reply.None == (len(chosen) == 1):
		return fmt.Errorf("%w: choose exactly one option for each item", ErrInvalid)
	case reply.None:
		answered := &outcome.rejected
		if item.changing {
			answered = &outcome.kept
		}
		for _, id := range options {
			*answered = append(*answered, answeredSelection{id: id, answer: options[0], comment: reply.Comment})
		}
	default:
		for _, id := range options {
			option := answeredSelection{id: id, answer: chosen[0], comment: reply.Comment}
			if id == chosen[0] {
				outcome.confirmed = append(outcome.confirmed, option)
			} else {
				outcome.declined = append(outcome.declined, option)
			}
		}
	}
	return nil
}
