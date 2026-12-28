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
	return answer(s, NeedList{}, func() (NeedList, error) { return s.CaseNeeds(ctx, caseID) })
}

func (s *Store) changeNeed(ctx context.Context, id int64, change func(tx *Tx, state *clientListState[Need, NeedLine]) error) (NeedList, error) {
	caseID, err := needList.changeItem(ctx, s, id, change)
	return s.needsAfter(ctx, caseID, err)
}

func (s *Store) AddNeeds(ctx context.Context, caseID int64, input NeedsInput) (NeedList, error) {
	if len(input.Needs) == 0 {
		return NeedList{}, fmt.Errorf("%w: add at least one list item", ErrInvalid)
	}
	err := needList.change(ctx, s, caseID, func(tx *Tx, state *clientListState[Need, NeedLine], now string) error {
		return insertNeeds(ctx, tx, caseID, state.items, input.Needs, now)
	})
	return s.needsAfter(ctx, caseID, err)
}

func insertNeeds(ctx context.Context, tx *Tx, caseID int64, existing []Need, inputs []NeedInput, now string) error {
	known, added := slices.Clone(existing), []NeedInput{}
	for _, input := range inputs {
		input, err := input.normalized()
		if err != nil {
			return err
		}
		if slices.ContainsFunc(known, func(need Need) bool {
			return input.sameAs(need.Space, need.Text) || (input.SourceKey != "" && input.SourceKey == need.SourceKey)
		}) {
			continue
		}
		added = append(added, input)
		known = append(known, Need{Space: input.Space, Text: input.Text, SourceKey: input.SourceKey})
	}
	if len(added) == 0 {
		return nil
	}
	_, err := insertNeedRows(ctx, tx, caseID, len(existing), added, false, now)
	return err
}

func insertNeedRows(ctx context.Context, tx *Tx, caseID int64, listed int, inputs []NeedInput, byClient bool, now string) ([]int64, error) {
	if listed+len(inputs) > maxListItems {
		return nil, fmt.Errorf("%w: too many list items", ErrInvalid)
	}
	rows := make([][]any, len(inputs))
	for i, input := range inputs {
		if byClient && input.Priority == NeedFact {
			return nil, fmt.Errorf("%w: unknown need priority", ErrInvalid)
		}
		rows[i] = []any{caseID, input.Space, input.Text, input.Priority, byClient, NeedOpen, input.SourceKey, byClient, now}
	}
	return addRows(ctx, tx, "needs", `client_needs (case_id, space, text, priority, added_by_client, status, source_key, needs_review, created_at)`, `(?, ?, ?, ?, ?, ?, ?, ?, ?)`, rows)
}

func restoreNeed(ctx context.Context, tx *Tx, caseID int64, line NeedLine, now string) error {
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO client_needs (id, case_id, space, text, priority, client_note, added_by_client, status, needs_review, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?)`,
		line.ID, caseID, line.Space, line.Text, line.Priority, line.Note, line.AddedByClient, NeedOpen, now); err != nil {
		return fmt.Errorf("restore need: %w", err)
	}
	return nil
}

func (s *Store) UpdateNeed(ctx context.Context, id int64, input NeedInput) (NeedList, error) {
	input, err := input.normalized()
	if err != nil {
		return NeedList{}, err
	}
	return s.changeNeed(ctx, id, func(tx *Tx, state *clientListState[Need, NeedLine]) error {
		if slices.ContainsFunc(state.items, func(need Need) bool { return need.ID != id && input.sameAs(need.Space, need.Text) }) {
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

func (input NeedStatusInput) normalized() (NeedStatusInput, error) {
	input.Reason = strings.TrimSpace(input.Reason)
	switch input.Status {
	case NeedOpen, NeedPlanned:
		input.Reason = ""
	case NeedSkipped:
		if input.Reason == "" {
			return input, fmt.Errorf("%w: a skipped need needs a reason", ErrInvalid)
		}
		if tooLong(input.Reason, maxNeedTextRunes) {
			return input, fmt.Errorf("%w: need is too long", ErrInvalid)
		}
	default:
		return input, fmt.Errorf("%w: unknown need status", ErrInvalid)
	}
	return input, nil
}

func (s *Store) SetNeedStatus(ctx context.Context, id int64, input NeedStatusInput) (NeedList, error) {
	input, err := input.normalized()
	if err != nil {
		return NeedList{}, err
	}
	return s.changeNeed(ctx, id, func(tx *Tx, state *clientListState[Need, NeedLine]) error {
		if input.Status == NeedPlanned {
			tx.later(`DELETE FROM need_landings l WHERE l.need_id = ? AND NOT `+landingStands, id)
		}
		return saveNeedStatuses(ctx, tx, state, map[int64]NeedStatusInput{id: input})
	})
}

func (s *Store) SetNeedStatuses(ctx context.Context, caseID int64, statuses map[int64]NeedStatusInput) (NeedList, error) {
	err := needList.change(ctx, s, caseID, func(tx *Tx, state *clientListState[Need, NeedLine], _ string) error {
		checked := map[int64]NeedStatusInput{}
		for id, input := range statuses {
			input, err := input.normalized()
			if err != nil {
				return err
			}
			if state.index(id) < 0 {
				return ErrNotFound
			}
			checked[id] = input
		}
		return saveNeedStatuses(ctx, tx, state, checked)
	})
	return s.needsAfter(ctx, caseID, err)
}

func saveNeedStatuses(ctx context.Context, tx *Tx, state *clientListState[Need, NeedLine], statuses map[int64]NeedStatusInput) error {
	ids, values, reasons := []int64{}, []string{}, []string{}
	for id, input := range statuses {
		if state.items[state.index(id)].Priority == NeedFact {
			return fmt.Errorf("%w: a fact about the home has nothing to plan", ErrWrongState)
		}
		ids, values, reasons = append(ids, id), append(values, string(input.Status)), append(reasons, input.Reason)
	}
	tx.later(`UPDATE client_needs SET status = chosen.status, skip_reason = chosen.reason, needs_review = FALSE
		 FROM unnest(CAST(? AS BIGINT[]), CAST(? AS TEXT[]), CAST(? AS TEXT[])) chosen(id, status, reason) WHERE client_needs.id = chosen.id`, ids, values, reasons)
	for i, line := range state.sent {
		if input, changed := statuses[line.ID]; changed {
			state.sent[i].SkipReason = input.Reason
		}
	}
	return nil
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
	return needList.confirm(ctx, s, caseID, by, reply.listReply(), reply.additions(ctx, caseID))
}

func (s *Store) AskNeedsChange(ctx context.Context, caseID int64, by Requester, message string, reply NeedsReply) error {
	return needList.askChange(ctx, s, caseID, by, message, reply.listReply(), reply.additions(ctx, caseID))
}

func (reply NeedsReply) listReply() listReply {
	return listReply{seen: reply.Seen, notes: reply.Notes, added: len(reply.Added)}
}

func (reply NeedsReply) additions(ctx context.Context, caseID int64) listAdditions[Need, NeedLine] {
	return func(tx *Tx, state *clientListState[Need, NeedLine], now string) (int, error) {
		return addRequestedNeeds(ctx, tx, caseID, state, reply.Added, now)
	}
}

func addRequestedNeeds(ctx context.Context, tx *Tx, caseID int64, state *clientListState[Need, NeedLine], additions []NeedAddition, now string) (int, error) {
	before := len(state.sent)
	for _, addition := range additions {
		input, err := NeedInput{Space: addition.Space, Text: addition.Text, Priority: addition.Priority}.normalized()
		if err != nil {
			return 0, err
		}
		if slices.ContainsFunc(state.sent, func(line NeedLine) bool { return input.sameAs(line.Space, line.Text) }) {
			continue
		}
		line := NeedLine{Space: input.Space, Text: input.Text, Priority: input.Priority, AddedByClient: true}
		if index := slices.IndexFunc(state.items, func(need Need) bool { return input.sameAs(need.Space, need.Text) }); index >= 0 {
			line.ID, line.AddedByClient, line.SkipReason = state.items[index].ID, false, state.items[index].SkipReason
			if err := needList.flagForReview(ctx, tx, line.ID); err != nil {
				return 0, err
			}
		} else {
			ids, err := insertNeedRows(ctx, tx, caseID, max(len(state.items), len(state.sent)), []NeedInput{input}, true, now)
			if err != nil {
				return 0, err
			}
			line.ID = ids[0]
		}
		state.sent = append(state.sent, line)
	}
	return len(state.sent) - before, nil
}
