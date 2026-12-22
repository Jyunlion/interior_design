package store

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

func (list clientList[I, L]) change(ctx context.Context, s *Store, caseID int64, change func(tx *Tx, state *clientListState[I, L], now string) error) error {
	return s.inTx(ctx, func(tx *Tx) error {
		return list.changeIn(ctx, tx, caseID, s.timestamp(), change)
	})
}

func (list clientList[I, L]) changeIn(ctx context.Context, tx *Tx, caseID int64, now string, change func(tx *Tx, state *clientListState[I, L], now string) error) error {
	if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&caseID); err != nil {
		return notFoundIfNoRows(err)
	}
	before, err := list.load(ctx, tx, caseID)
	if err != nil {
		return err
	}
	changed := before
	changed.sent = slices.Clone(before.sent)
	if err := change(tx, &changed, now); err != nil {
		return err
	}
	after, err := list.load(ctx, tx, caseID)
	if err != nil {
		return err
	}
	after.sent, after.everSent = changed.sent, changed.everSent
	slices.SortStableFunc(after.sent, func(a, b L) int { return cmp.Compare(a.lineID(), b.lineID()) })
	newRound := before.clientAwaited() != after.clientAwaited() || before.everSent != after.everSent || !sameAgreement(before.sent, after.sent)
	if err := list.saveState(ctx, tx, caseID, after, newRound, now); err != nil {
		return err
	}
	return touchCase(ctx, tx, caseID, now)
}

func (list clientList[I, L]) saveState(ctx context.Context, tx *Tx, caseID int64, state clientListState[I, L], newRound bool, now string) error {
	sent := ""
	if state.everSent {
		lines, err := json.Marshal(append([]L{}, state.sent...))
		if err != nil {
			return fmt.Errorf("encode sent list: %w", err)
		}
		sent = string(lines)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO `+list.states+` AS st (case_id, awaiting, unsent, sent_lines, changed_at) VALUES (?, ?, ?, ?, ?)
		 ON CONFLICT (case_id) DO UPDATE SET awaiting = excluded.awaiting, unsent = excluded.unsent, sent_lines = excluded.sent_lines,
			changed_at = CASE WHEN ? THEN excluded.changed_at ELSE st.changed_at END,
			reminded_at = CASE WHEN ? THEN NULL ELSE st.reminded_at END,
			remind_count = CASE WHEN ? THEN 0 ELSE st.remind_count END`,
		caseID, state.clientAwaited(), state.unsent(), sent, now, newRound, newRound, newRound); err != nil {
		return fmt.Errorf("save list state: %w", err)
	}
	return nil
}

func (state *clientListState[I, L]) send() {
	state.sent, state.everSent = state.draft(), true
}

func (list clientList[I, L]) markSent(ctx context.Context, tx *Tx, caseID int64, now string) error {
	return list.changeIn(ctx, tx, caseID, now, func(_ *Tx, state *clientListState[I, L], _ string) error {
		if len(state.items) > 0 || state.everSent {
			state.send()
		}
		return nil
	})
}

func (list clientList[I, L]) sendIfNeverSent(ctx context.Context, s *Store, caseID int64) error {
	var sent bool
	if err := s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM `+list.states+` WHERE case_id = ? AND sent_lines <> '')`, caseID).Scan(&sent); err != nil {
		return fmt.Errorf("read list state: %w", err)
	}
	if sent {
		return nil
	}
	return s.inTx(ctx, func(tx *Tx) error {
		return list.changeIn(ctx, tx, caseID, s.timestamp(), func(_ *Tx, state *clientListState[I, L], _ string) error {
			if len(state.items) > 0 && !state.everSent {
				state.send()
			}
			return nil
		})
	})
}

func markListSent(ctx context.Context, tx *Tx, kind ShareKind, caseID int64, now string) error {
	switch kind {
	case ShareNeeds:
		return needList.markSent(ctx, tx, caseID, now)
	case ShareOutlets:
		return outletList.markSent(ctx, tx, caseID, now)
	}
	return nil
}

func (s *Store) sendOpenedList(ctx context.Context, kind ShareKind, caseID int64) error {
	switch kind {
	case ShareNeeds:
		return needList.sendIfNeverSent(ctx, s, caseID)
	case ShareOutlets:
		return outletList.sendIfNeverSent(ctx, s, caseID)
	}
	return nil
}

func (list clientList[I, L]) changeItem(ctx context.Context, s *Store, id int64, change func(tx *Tx, state *clientListState[I, L]) error) (int64, error) {
	var caseID int64
	if err := s.db.QueryRowContext(ctx, `SELECT case_id FROM `+list.items+` WHERE id = ?`, id).Scan(&caseID); err != nil {
		return 0, notFoundIfNoRows(err)
	}
	return caseID, list.change(ctx, s, caseID, func(tx *Tx, state *clientListState[I, L], _ string) error {
		if state.index(id) < 0 {
			return ErrNotFound
		}
		return change(tx, state)
	})
}

func (list clientList[I, L]) deleteItem(ctx context.Context, s *Store, id int64) (int64, error) {
	return list.changeItem(ctx, s, id, func(tx *Tx, _ *clientListState[I, L]) error {
		if _, err := tx.ExecContext(ctx, `DELETE FROM `+list.items+` WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete list item: %w", err)
		}
		return nil
	})
}

func (list clientList[I, L]) markReviewed(ctx context.Context, s *Store, caseID int64) error {
	if _, err := s.db.ExecContext(ctx, `UPDATE `+list.items+` SET needs_review = FALSE WHERE case_id = ? AND needs_review`, caseID); err != nil {
		return fmt.Errorf("mark list reviewed: %w", err)
	}
	return nil
}

func (list clientList[I, L]) shareWithClient(ctx context.Context, s *Store, caseID int64) error {
	return list.change(ctx, s, caseID, func(tx *Tx, state *clientListState[I, L], now string) error {
		if len(state.items) == 0 && len(state.sent) == 0 {
			return fmt.Errorf("%w: add at least one list item", ErrInvalid)
		}
		_, err := ensureShareLink(ctx, tx, caseID, list.share, caseID, now)
		return err
	})
}

func (list clientList[I, L]) recordReminder(ctx context.Context, s *Store, caseID int64) error {
	result, err := s.db.ExecContext(ctx, `UPDATE `+list.states+` SET reminded_at = ?, remind_count = remind_count + 1 WHERE case_id = ? AND awaiting
		AND EXISTS (SELECT 1 FROM share_links WHERE kind = ? AND target_id = ? AND revoked_at IS NULL)`, s.timestamp(), caseID, list.share, caseID)
	if err != nil {
		return fmt.Errorf("record list reminder: %w", err)
	}
	if updated, err := result.RowsAffected(); err != nil || updated == 0 {
		return fmt.Errorf("%w: the list is not waiting for confirmation", ErrWrongState)
	}
	return nil
}

type listReply struct {
	seen  string
	notes []ListNoteInput
	added int
}

type listAdditions[I clientListItem[L], L clientListLine[L]] func(tx *Tx, state *clientListState[I, L], now string) (int, error)

func (list clientList[I, L]) confirm(ctx context.Context, s *Store, caseID int64, by Requester, reply listReply, add listAdditions[I, L]) error {
	name, err := signerName(by.Name)
	if err != nil {
		return err
	}
	if reply.seen == "" {
		return fmt.Errorf("%w: the list page is out of date", ErrWrongState)
	}
	if reply.added > maxListAdditions || len(reply.notes) > maxListItems {
		return fmt.Errorf("%w: too many list items", ErrInvalid)
	}
	return list.change(ctx, s, caseID, func(tx *Tx, state *clientListState[I, L], now string) error {
		if len(state.shown()) == 0 || reply.seen != state.fingerprint() {
			return fmt.Errorf("%w: the list changed since the client opened it", ErrWrongState)
		}
		if !state.everSent {
			state.send()
		}
		awaited := state.awaiting()
		changed, err := list.saveNotes(ctx, tx, caseID, state, reply.notes, now)
		if err != nil {
			return err
		}
		added, err := add(tx, state, now)
		if err != nil {
			return err
		}
		if !awaited && changed+added == 0 {
			return fmt.Errorf("%w: this list is already confirmed", ErrWrongState)
		}
		return list.saveConfirmation(ctx, tx, caseID, *state, by, name, now)
	})
}

func (list clientList[I, L]) saveConfirmation(ctx context.Context, tx *Tx, caseID int64, state clientListState[I, L], by Requester, name, now string) error {
	version := 1
	if state.confirmed != nil {
		version = state.confirmed.Version + 1
	}
	if version > maxListConfirmations {
		return fmt.Errorf("%w: this list was confirmed too many times", ErrWrongState)
	}
	lines, err := json.Marshal(state.sent)
	if err != nil {
		return fmt.Errorf("encode list confirmation: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO `+list.confirmations+` (case_id, version, lines, confirmed_at, confirmed_by, confirmed_ip, confirmed_user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		caseID, version, string(lines), now, name, by.IP, by.UserAgent); err != nil {
		return fmt.Errorf("insert list confirmation: %w", err)
	}
	return nil
}

func (list clientList[I, L]) saveNotes(ctx context.Context, tx *Tx, caseID int64, state *clientListState[I, L], notes []ListNoteInput, now string) (int, error) {
	changed := 0
	for _, input := range notes {
		note := strings.TrimSpace(input.Note)
		if tooLong(note, maxListNoteRunes) {
			return 0, fmt.Errorf("%w: list note is too long", ErrInvalid)
		}
		index := slices.IndexFunc(state.sent, func(line L) bool { return line.lineID() == input.ID })
		if index < 0 {
			return 0, fmt.Errorf("%w: the list changed since the client opened it", ErrWrongState)
		}
		if state.sent[index].noteFromClient() == note {
			continue
		}
		state.sent[index] = state.sent[index].withNote(note)
		if err := list.saveNote(ctx, tx, caseID, *state, state.sent[index], now); err != nil {
			return 0, err
		}
		changed++
	}
	return changed, nil
}

func (list clientList[I, L]) saveNote(ctx context.Context, tx *Tx, caseID int64, state clientListState[I, L], line L, now string) error {
	if state.index(line.lineID()) < 0 && line.noteFromClient() != "" {
		return list.restore(ctx, tx, caseID, line, now)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE `+list.items+` SET client_note = ?, needs_review = TRUE WHERE id = ?`, line.noteFromClient(), line.lineID()); err != nil {
		return fmt.Errorf("save list note: %w", err)
	}
	return nil
}

func (list clientList[I, L]) flagForReview(ctx context.Context, tx *Tx, id int64) error {
	if _, err := tx.ExecContext(ctx, `UPDATE `+list.items+` SET needs_review = TRUE WHERE id = ?`, id); err != nil {
		return fmt.Errorf("flag list item: %w", err)
	}
	return nil
}
