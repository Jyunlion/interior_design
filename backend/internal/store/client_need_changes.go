package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

type NeedNoteInput struct {
	ID   int64  `json:"id"`
	Note string `json:"note"`
}

type NeedAddition struct {
	Space    string       `json:"space"`
	Text     string       `json:"text"`
	Priority NeedPriority `json:"priority"`
}

type NeedsReply struct {
	Seen  string          `json:"seen"`
	Notes []NeedNoteInput `json:"notes"`
	Added []NeedAddition  `json:"added"`
}

func (s *Store) changeNeeds(ctx context.Context, caseID int64, change func(tx *Tx, before needState, now string) error) error {
	return s.inTx(ctx, func(tx *Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&caseID); err != nil {
			return notFoundIfNoRows(err)
		}
		before, err := loadNeedState(ctx, tx, caseID)
		if err != nil {
			return err
		}
		now := s.timestamp()
		if err := change(tx, before, now); err != nil {
			return err
		}
		after, err := loadNeedState(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if err := saveNeedsAwaiting(ctx, tx, caseID, before.awaiting(), after.awaiting(), now); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, now)
	})
}

func saveNeedsAwaiting(ctx context.Context, tx *Tx, caseID int64, before, after bool, now string) error {
	if before == after {
		return nil
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO case_need_lists (case_id, awaiting, changed_at) VALUES (?, ?, ?)
		 ON CONFLICT (case_id) DO UPDATE SET awaiting = excluded.awaiting, changed_at = excluded.changed_at, reminded_at = NULL, remind_count = 0`,
		caseID, after, now); err != nil {
		return fmt.Errorf("save needs state: %w", err)
	}
	if !after {
		return nil
	}
	if _, err := tx.ExecContext(ctx, `UPDATE share_links SET sent_at = NULL WHERE kind = ? AND target_id = ? AND revoked_at IS NULL`, ShareNeeds, caseID); err != nil {
		return fmt.Errorf("mark needs link unsent: %w", err)
	}
	return nil
}

func (s *Store) changeNeed(ctx context.Context, id int64, change func(tx *Tx, need Need, before needState) error) (NeedList, error) {
	var caseID int64
	if err := s.db.QueryRowContext(ctx, `SELECT case_id FROM client_needs WHERE id = ?`, id).Scan(&caseID); err != nil {
		return NeedList{}, notFoundIfNoRows(err)
	}
	err := s.changeNeeds(ctx, caseID, func(tx *Tx, before needState, _ string) error {
		index := slices.IndexFunc(before.needs, func(need Need) bool { return need.ID == id })
		if index < 0 {
			return ErrNotFound
		}
		return change(tx, before.needs[index], before)
	})
	if err != nil {
		return NeedList{}, err
	}
	return s.CaseNeeds(ctx, caseID)
}

func (s *Store) AddNeeds(ctx context.Context, caseID int64, input NeedsInput) (NeedList, error) {
	if len(input.Needs) == 0 {
		return NeedList{}, fmt.Errorf("%w: add at least one need", ErrInvalid)
	}
	err := s.changeNeeds(ctx, caseID, func(tx *Tx, before needState, now string) error {
		_, err := insertNeeds(ctx, tx, caseID, before.needs, input.Needs, false, now)
		return err
	})
	if err != nil {
		return NeedList{}, err
	}
	return s.CaseNeeds(ctx, caseID)
}

func insertNeeds(ctx context.Context, tx *Tx, caseID int64, existing []Need, inputs []NeedInput, byClient bool, now string) (int, error) {
	known := slices.Clone(existing)
	for _, input := range inputs {
		input, err := input.normalized()
		if err != nil {
			return 0, err
		}
		if slices.ContainsFunc(known, func(need Need) bool {
			return input.sameAs(need.Space, need.Text) || (input.SourceKey != "" && input.SourceKey == need.SourceKey)
		}) {
			continue
		}
		if len(known) >= maxNeeds {
			return 0, fmt.Errorf("%w: too many needs", ErrInvalid)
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
	return s.changeNeed(ctx, id, func(tx *Tx, _ Need, before needState) error {
		if slices.ContainsFunc(before.needs, func(need Need) bool { return need.ID != id && input.sameAs(need.Space, need.Text) }) {
			return fmt.Errorf("%w: this space already lists the same need", ErrInvalid)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE client_needs SET space = ?, text = ?, priority = ?, needs_review = FALSE WHERE id = ?`,
			input.Space, input.Text, input.Priority, id); err != nil {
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
	return s.changeNeed(ctx, id, func(tx *Tx, _ Need, _ needState) error {
		if _, err := tx.ExecContext(ctx, `UPDATE client_needs SET status = ?, skip_reason = ?, needs_review = FALSE WHERE id = ?`, input.Status, reason, id); err != nil {
			return fmt.Errorf("set need status: %w", err)
		}
		return nil
	})
}

func (s *Store) DeleteNeed(ctx context.Context, id int64) (NeedList, error) {
	return s.changeNeed(ctx, id, func(tx *Tx, _ Need, _ needState) error {
		if _, err := tx.ExecContext(ctx, `DELETE FROM client_needs WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete need: %w", err)
		}
		return nil
	})
}

func (s *Store) MarkNeedsReviewed(ctx context.Context, caseID int64) (NeedList, error) {
	if _, err := s.db.ExecContext(ctx, `UPDATE client_needs SET needs_review = FALSE WHERE case_id = ? AND needs_review`, caseID); err != nil {
		return NeedList{}, fmt.Errorf("mark needs reviewed: %w", err)
	}
	return s.CaseNeeds(ctx, caseID)
}

func (s *Store) ShareNeeds(ctx context.Context, caseID int64) (NeedList, error) {
	err := s.changeNeeds(ctx, caseID, func(tx *Tx, before needState, now string) error {
		if len(before.needs) == 0 {
			return fmt.Errorf("%w: add at least one need", ErrInvalid)
		}
		_, err := ensureShareLink(ctx, tx, caseID, ShareNeeds, caseID, now)
		return err
	})
	if err != nil {
		return NeedList{}, err
	}
	return s.CaseNeeds(ctx, caseID)
}

func (s *Store) RecordNeedsReminder(ctx context.Context, caseID int64) (NeedList, error) {
	result, err := s.db.ExecContext(ctx, `UPDATE case_need_lists SET reminded_at = ?, remind_count = remind_count + 1 WHERE case_id = ? AND awaiting
		AND EXISTS (SELECT 1 FROM share_links WHERE kind = ? AND target_id = ? AND revoked_at IS NULL)`, s.timestamp(), caseID, ShareNeeds, caseID)
	if err != nil {
		return NeedList{}, fmt.Errorf("record needs reminder: %w", err)
	}
	if updated, err := result.RowsAffected(); err != nil || updated == 0 {
		return NeedList{}, fmt.Errorf("%w: the needs list is not waiting for confirmation", ErrWrongState)
	}
	return s.CaseNeeds(ctx, caseID)
}

func (s *Store) ConfirmNeeds(ctx context.Context, caseID int64, by Requester, reply NeedsReply) error {
	name, err := signerName(by.Name)
	if err != nil {
		return err
	}
	if reply.Seen == "" {
		return fmt.Errorf("%w: the needs page is out of date", ErrWrongState)
	}
	if len(reply.Added) > maxNeedAdditions {
		return fmt.Errorf("%w: too many needs", ErrInvalid)
	}
	return s.changeNeeds(ctx, caseID, func(tx *Tx, before needState, now string) error {
		if len(before.needs) == 0 || reply.Seen != needsFingerprint(before.needs, before.confirmed) {
			return fmt.Errorf("%w: needs changed since the client opened them", ErrWrongState)
		}
		changed, err := saveNeedNotes(ctx, tx, before.needs, reply.Notes)
		if err != nil {
			return err
		}
		added, err := insertNeeds(ctx, tx, caseID, before.needs, needInputs(reply.Added), true, now)
		if err != nil {
			return err
		}
		if !before.awaiting() && changed+added == 0 {
			return fmt.Errorf("%w: these needs are already confirmed", ErrWrongState)
		}
		needs, err := queryNeeds(ctx, tx, `case_id = ?`, caseID)
		if err != nil {
			return err
		}
		version := 1
		if before.confirmed != nil {
			version = before.confirmed.Version + 1
		}
		if version > maxNeedConfirmations {
			return fmt.Errorf("%w: these needs were confirmed too many times", ErrWrongState)
		}
		lines, err := json.Marshal(needLines(needs))
		if err != nil {
			return fmt.Errorf("encode need confirmation: %w", err)
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO client_need_confirmations (case_id, version, lines, confirmed_at, confirmed_by, confirmed_ip, confirmed_user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)`,
			caseID, version, string(lines), now, name, by.IP, by.UserAgent); err != nil {
			return fmt.Errorf("insert need confirmation: %w", err)
		}
		return nil
	})
}

func needInputs(additions []NeedAddition) []NeedInput {
	inputs := make([]NeedInput, len(additions))
	for i, addition := range additions {
		inputs[i] = NeedInput{Space: addition.Space, Text: addition.Text, Priority: addition.Priority}
	}
	return inputs
}

func saveNeedNotes(ctx context.Context, tx *Tx, needs []Need, notes []NeedNoteInput) (int, error) {
	changed := 0
	for _, input := range notes {
		note := strings.TrimSpace(input.Note)
		if tooLong(note, maxNeedTextRunes) {
			return 0, fmt.Errorf("%w: need is too long", ErrInvalid)
		}
		index := slices.IndexFunc(needs, func(need Need) bool { return need.ID == input.ID })
		if index < 0 {
			return 0, fmt.Errorf("%w: needs changed since the client opened them", ErrWrongState)
		}
		if needs[index].ClientNote == note {
			continue
		}
		if _, err := tx.ExecContext(ctx, `UPDATE client_needs SET client_note = ?, needs_review = TRUE WHERE id = ?`, note, input.ID); err != nil {
			return 0, fmt.Errorf("save need note: %w", err)
		}
		changed++
	}
	return changed, nil
}
