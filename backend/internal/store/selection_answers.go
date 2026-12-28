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
		turnedDown := `status = ?, rejected_at = ?, rejected_by = ?, client_comment = answered.comment`
		for _, group := range []struct {
			options []answeredSelection
			columns string
			args    []any
		}{
			{outcome.confirmed, `status = ?, confirmed_at = ?, confirmed_by = ?, confirmed_ip = ?, confirmed_user_agent = ?, client_comment = answered.comment`, []any{SelectionConfirmed, now, name, by.IP, by.UserAgent}},
			{outcome.declined, `status = ?`, []any{SelectionDeclined}},
			{outcome.rejected, turnedDown, []any{SelectionRejected, now, name}},
			{outcome.kept, turnedDown, []any{SelectionDeclined, now, name}},
		} {
			if err := saveSelectionAnswers(ctx, tx, group.options, group.columns, group.args); err != nil {
				return err
			}
		}
		if err := clearSelectionsReminder(ctx, tx, caseID); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
}

func saveSelectionAnswers(ctx context.Context, tx *Tx, options []answeredSelection, columns string, args []any) error {
	if len(options) == 0 {
		return nil
	}
	ids, answers, comments := make([]int64, len(options)), make([]int64, len(options)), make([]string, len(options))
	for i, option := range options {
		ids[i], answers[i], comments[i] = option.id, option.answer, option.comment
	}
	tx.later(`UPDATE material_selections SET `+columns+`, answer_id = answered.answer
		 FROM unnest(CAST(? AS BIGINT[]), CAST(? AS BIGINT[]), CAST(? AS TEXT[])) answered(id, answer, comment) WHERE material_selections.id = answered.id`,
		append(args, ids, answers, comments)...)
	return nil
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
