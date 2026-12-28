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
	if err := lockCase(ctx, tx, caseID); err != nil {
		return err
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
	after := changed
	if !changed.itemsKept {
		if after.items, err = list.queryItems(ctx, tx, `case_id = ?`, caseID); err != nil {
			return err
		}
	}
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
	replaced, err := json.Marshal(append([]L{}, state.replaced...))
	if err != nil {
		return fmt.Errorf("encode replaced list: %w", err)
	}
	tx.later(`INSERT INTO `+list.states+` AS st (case_id, awaiting, unsent, sent_lines, seen_lines, changed_at) VALUES (?, ?, ?, ?, ?, ?)
		 ON CONFLICT (case_id) DO UPDATE SET awaiting = excluded.awaiting, unsent = excluded.unsent, sent_lines = excluded.sent_lines, seen_lines = excluded.seen_lines,
			changed_at = CASE WHEN ? THEN excluded.changed_at ELSE st.changed_at END,
			reminded_at = CASE WHEN ? THEN NULL ELSE st.reminded_at END,
			remind_count = CASE WHEN ? THEN 0 ELSE st.remind_count END`,
		caseID, state.clientAwaited(), state.unsent(), sent, string(replaced), now, newRound, newRound, newRound)
	return nil
}

func (state *clientListState[I, L]) send() {
	state.sent, state.everSent = state.draft(), true
}

func (list clientList[I, L]) markSent(ctx context.Context, tx *Tx, caseID int64, now string) error {
	return list.changeIn(ctx, tx, caseID, now, func(tx *Tx, state *clientListState[I, L], now string) error {
		if state.everSent && state.unsent() {
			if err := list.replaceSeen(ctx, tx, caseID, state); err != nil {
				return err
			}
		}
		state.itemsKept = true
		if len(state.items) > 0 || state.everSent {
			state.send()
		}
		return list.answerAsk(ctx, tx, caseID, state, now)
	})
}

func (list clientList[I, L]) replaceSeen(ctx context.Context, tx *Tx, caseID int64, state *clientListState[I, L]) error {
	var opened bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM share_links WHERE kind = ? AND target_id = ? AND revoked_at IS NULL AND first_opened_at IS NOT NULL)`, list.share, caseID).Scan(&opened); err != nil {
		return fmt.Errorf("check list opens: %w", err)
	}
	if !opened {
		return nil
	}
	state.replaced = state.sent
	return forgetOpens(ctx, tx, list.share, caseID)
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
			state.itemsKept = true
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
	case ShareCabinets:
		return cabinetList.markSent(ctx, tx, caseID, now)
	case ShareLights:
		return lightList.markSent(ctx, tx, caseID, now)
	case ShareDoors:
		return doorList.markSent(ctx, tx, caseID, now)
	case ShareAircons:
		return airconList.markSent(ctx, tx, caseID, now)
	}
	return nil
}

func (s *Store) sendOpenedList(ctx context.Context, kind ShareKind, caseID int64) error {
	switch kind {
	case ShareNeeds:
		return needList.sendIfNeverSent(ctx, s, caseID)
	case ShareOutlets:
		return outletList.sendIfNeverSent(ctx, s, caseID)
	case ShareCabinets:
		return cabinetList.sendIfNeverSent(ctx, s, caseID)
	case ShareLights:
		return lightList.sendIfNeverSent(ctx, s, caseID)
	case ShareDoors:
		return doorList.sendIfNeverSent(ctx, s, caseID)
	case ShareAircons:
		return airconList.sendIfNeverSent(ctx, s, caseID)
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

type listFinish[I clientListItem[L], L clientListLine[L]] func(tx *Tx, state *clientListState[I, L], written []int64, name, now string) error

func (list clientList[I, L]) answer(ctx context.Context, s *Store, caseID int64, by Requester, reply listReply, add listAdditions[I, L], finish listFinish[I, L]) error {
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
		written, err := list.saveNotes(ctx, tx, caseID, state, reply.notes, now)
		if err != nil {
			return err
		}
		added, err := add(tx, state, now)
		if err != nil {
			return err
		}
		for _, line := range state.sent[len(state.sent)-added:] {
			written = append(written, line.lineID())
		}
		state.itemsKept = len(written) == 0
		return finish(tx, state, written, name, now)
	})
}

func (list clientList[I, L]) confirm(ctx context.Context, s *Store, caseID int64, by Requester, reply listReply, add listAdditions[I, L]) error {
	return list.answer(ctx, s, caseID, by, reply, add, func(tx *Tx, state *clientListState[I, L], written []int64, name, now string) error {
		if len(written) == 0 && !state.awaiting() {
			return fmt.Errorf("%w: this list is already confirmed", ErrWrongState)
		}
		if err := list.settleAsk(ctx, tx, caseID, state, now); err != nil {
			return err
		}
		return list.saveConfirmation(ctx, tx, caseID, state, by, name, now)
	})
}

func requestedLines[A, L any](additions []A, line func(A) (L, error)) ([]L, error) {
	lines := make([]L, len(additions))
	for i, addition := range additions {
		var err error
		if lines[i], err = line(addition); err != nil {
			return nil, err
		}
	}
	return lines, nil
}

func confirmWithRequests[I clientListItem[L], L requestableLine[L]](ctx context.Context, s *Store, list clientList[I, L], caseID int64, by Requester, reply listReply, requested func() ([]L, error)) error {
	return list.confirm(ctx, s, caseID, by, reply, addRequests(ctx, list, caseID, requested))
}

func askWithRequests[I clientListItem[L], L requestableLine[L]](ctx context.Context, s *Store, list clientList[I, L], caseID int64, by Requester, message string, reply listReply, requested func() ([]L, error)) error {
	return list.askChange(ctx, s, caseID, by, message, reply, addRequests(ctx, list, caseID, requested))
}

func addRequests[I clientListItem[L], L requestableLine[L]](ctx context.Context, list clientList[I, L], caseID int64, requested func() ([]L, error)) listAdditions[I, L] {
	return func(tx *Tx, state *clientListState[I, L], now string) (int, error) {
		lines, err := requested()
		if err != nil {
			return 0, err
		}
		return addRequestedLines(ctx, tx, list, caseID, state, lines, now)
	}
}

func addRequestedLines[I clientListItem[L], L requestableLine[L]](ctx context.Context, tx *Tx, list clientList[I, L], caseID int64, state *clientListState[I, L], lines []L, now string) (int, error) {
	before, drafted := len(state.sent), state.draft()
	for _, line := range lines {
		if slices.ContainsFunc(state.sent, line.sameItem) {
			continue
		}
		if index := slices.IndexFunc(drafted, line.sameItem); index >= 0 {
			id := drafted[index].lineID()
			if err := list.flagForReview(ctx, tx, id); err != nil {
				return 0, err
			}
			state.sent = append(state.sent, line.listedAs(id, drafted[index].requestedByClient()))
			continue
		}
		ids, err := list.insertWithin(ctx, tx, caseID, max(len(drafted), len(state.sent)), []L{line}, now)
		if err != nil {
			return 0, err
		}
		state.sent = append(state.sent, line.listedAs(ids[0], true))
	}
	return len(state.sent) - before, nil
}

func addListLines[I clientListItem[L], L requestableLine[L]](ctx context.Context, s *Store, list clientList[I, L], caseID int64, lines []L) error {
	if len(lines) == 0 {
		return fmt.Errorf("%w: add at least one list item", ErrInvalid)
	}
	return list.change(ctx, s, caseID, func(tx *Tx, state *clientListState[I, L], now string) error {
		listed := state.draft()
		before := len(listed)
		for _, line := range lines {
			if !slices.ContainsFunc(listed, line.sameItem) {
				listed = append(listed, line)
			}
		}
		if added := listed[before:]; len(added) > 0 {
			_, err := list.insertWithin(ctx, tx, caseID, before, added, now)
			return err
		}
		return nil
	})
}

func (list clientList[I, L]) insertWithin(ctx context.Context, tx *Tx, caseID int64, listed int, lines []L, now string) ([]int64, error) {
	if listed+len(lines) > maxListItems {
		return nil, fmt.Errorf("%w: too many list items", ErrInvalid)
	}
	return list.insert(ctx, tx, caseID, lines, now)
}

func (list clientList[I, L]) saveConfirmation(ctx context.Context, tx *Tx, caseID int64, state *clientListState[I, L], by Requester, name, now string) error {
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
	tx.later(`INSERT INTO `+list.confirmations+` (case_id, version, lines, confirmed_at, confirmed_by, confirmed_ip, confirmed_user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		caseID, version, string(lines), now, name, by.IP, by.UserAgent)
	state.confirmed = &ListConfirmation[L]{CaseID: caseID, Version: version, Lines: slices.Clone(state.sent), ConfirmedAt: mustParseTime(now), ConfirmedBy: name}
	return nil
}

func (list clientList[I, L]) saveNotes(ctx context.Context, tx *Tx, caseID int64, state *clientListState[I, L], notes []ListNoteInput, now string) ([]int64, error) {
	changed := []int64{}
	for _, input := range notes {
		note := strings.TrimSpace(input.Note)
		if tooLong(note, maxListNoteRunes) {
			return nil, fmt.Errorf("%w: list note is too long", ErrInvalid)
		}
		index := slices.IndexFunc(state.sent, func(line L) bool { return line.lineID() == input.ID })
		if index < 0 {
			return nil, fmt.Errorf("%w: the list changed since the client opened it", ErrWrongState)
		}
		if state.sent[index].noteFromClient() == note {
			continue
		}
		state.sent[index] = state.sent[index].withNote(note)
		if err := list.saveNote(ctx, tx, caseID, *state, state.sent[index], now); err != nil {
			return nil, err
		}
		changed = append(changed, input.ID)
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
