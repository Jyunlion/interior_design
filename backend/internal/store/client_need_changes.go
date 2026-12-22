package store

import (
	"context"
	"fmt"
	"slices"
	"strings"
)

type NeedAddition struct {
	Space    string       `json:"space"`
	Text     string       `json:"text"`
	Priority NeedPriority `json:"priority"`
}

type NeedsReply struct {
	Seen  string          `json:"seen"`
	Notes []ListNoteInput `json:"notes"`
	Added []NeedAddition  `json:"added"`
}

func (s *Store) needsAfter(ctx context.Context, caseID int64, err error) (NeedList, error) {
	if err != nil {
		return NeedList{}, err
	}
	return s.CaseNeeds(ctx, caseID)
}

func (s *Store) changeNeed(ctx context.Context, id int64, change func(tx *Tx, before clientListState[Need, NeedLine]) error) (NeedList, error) {
	caseID, err := needList.changeItem(ctx, s, id, change)
	return s.needsAfter(ctx, caseID, err)
}

func (s *Store) AddNeeds(ctx context.Context, caseID int64, input NeedsInput) (NeedList, error) {
	if len(input.Needs) == 0 {
		return NeedList{}, fmt.Errorf("%w: add at least one list item", ErrInvalid)
	}
	err := needList.change(ctx, s, caseID, func(tx *Tx, before clientListState[Need, NeedLine], now string) error {
		_, err := insertNeeds(ctx, tx, caseID, before.items, input.Needs, false, now)
		return err
	})
	return s.needsAfter(ctx, caseID, err)
}

func insertNeeds(ctx context.Context, tx *Tx, caseID int64, existing []Need, inputs []NeedInput, byClient bool, now string) (int, error) {
	known := slices.Clone(existing)
	for _, input := range inputs {
		input, err := input.normalized()
		if err != nil {
			return 0, err
		}
		if byClient && input.Priority == NeedFact {
			return 0, fmt.Errorf("%w: unknown need priority", ErrInvalid)
		}
		if slices.ContainsFunc(known, func(need Need) bool {
			return input.sameAs(need.Space, need.Text) || (input.SourceKey != "" && input.SourceKey == need.SourceKey)
		}) {
			continue
		}
		if len(known) >= maxListItems {
			return 0, fmt.Errorf("%w: too many list items", ErrInvalid)
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO client_needs (case_id, space, text, priority, added_by_client, status, source_key, needs_review, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			caseID, input.Space, input.Text, input.Priority, byClient, NeedOpen, input.SourceKey, byClient, now); err != nil {
			return 0, fmt.Errorf("insert need: %w", err)
		}
		known = append(known, Need{Space: input.Space, Text: input.Text, SourceKey: input.SourceKey})
	}
	return len(known) - len(existing), nil
}

func (s *Store) UpdateNeed(ctx context.Context, id int64, input NeedInput) (NeedList, error) {
	input, err := input.normalized()
	if err != nil {
		return NeedList{}, err
	}
	return s.changeNeed(ctx, id, func(tx *Tx, before clientListState[Need, NeedLine]) error {
		if slices.ContainsFunc(before.items, func(need Need) bool { return need.ID != id && input.sameAs(need.Space, need.Text) }) {
			return fmt.Errorf("%w: this space already lists the same need", ErrInvalid)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE client_needs SET space = ?, text = ?, priority = ?, needs_review = FALSE,
			status = CASE WHEN ? THEN ? ELSE status END, skip_reason = CASE WHEN ? THEN '' ELSE skip_reason END WHERE id = ?`,
			input.Space, input.Text, input.Priority, input.Priority == NeedFact, NeedOpen, input.Priority == NeedFact, id); err != nil {
			return fmt.Errorf("update need: %w", err)
		}
		return nil
	})
}

func (s *Store) SetNeedStatus(ctx context.Context, id int64, input NeedStatusInput) (NeedList, error) {
	reason := strings.TrimSpace(input.Reason)
	switch input.Status {
	case NeedOpen, NeedPlanned:
		reason = ""
	case NeedSkipped:
		if reason == "" {
			return NeedList{}, fmt.Errorf("%w: a skipped need needs a reason", ErrInvalid)
		}
		if tooLong(reason, maxNeedTextRunes) {
			return NeedList{}, fmt.Errorf("%w: need is too long", ErrInvalid)
		}
	default:
		return NeedList{}, fmt.Errorf("%w: unknown need status", ErrInvalid)
	}
	return s.changeNeed(ctx, id, func(tx *Tx, before clientListState[Need, NeedLine]) error {
		if before.items[before.index(id)].Priority == NeedFact {
			return fmt.Errorf("%w: a fact about the home has nothing to plan", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE client_needs SET status = ?, skip_reason = ?, needs_review = FALSE WHERE id = ?`, input.Status, reason, id); err != nil {
			return fmt.Errorf("set need status: %w", err)
		}
		return nil
	})
}

func (s *Store) DeleteNeed(ctx context.Context, id int64) (NeedList, error) {
	caseID, err := needList.deleteItem(ctx, s, id)
	return s.needsAfter(ctx, caseID, err)
}

func (s *Store) MarkNeedsReviewed(ctx context.Context, caseID int64) (NeedList, error) {
	return s.needsAfter(ctx, caseID, needList.markReviewed(ctx, s, caseID))
}

func (s *Store) ShareNeeds(ctx context.Context, caseID int64) (NeedList, error) {
	return s.needsAfter(ctx, caseID, needList.shareWithClient(ctx, s, caseID))
}

func (s *Store) RecordNeedsReminder(ctx context.Context, caseID int64) (NeedList, error) {
	return s.needsAfter(ctx, caseID, needList.recordReminder(ctx, s, caseID))
}

func (s *Store) ConfirmNeeds(ctx context.Context, caseID int64, by Requester, reply NeedsReply) error {
	return needList.confirm(ctx, s, caseID, by, listReply{seen: reply.Seen, notes: reply.Notes, added: len(reply.Added)}, func(tx *Tx, before []Need, now string) (int, error) {
		return insertNeeds(ctx, tx, caseID, before, needInputs(reply.Added), true, now)
	})
}

func needInputs(additions []NeedAddition) []NeedInput {
	inputs := make([]NeedInput, len(additions))
	for i, addition := range additions {
		inputs[i] = NeedInput{Space: addition.Space, Text: addition.Text, Priority: addition.Priority}
	}
	return inputs
}
