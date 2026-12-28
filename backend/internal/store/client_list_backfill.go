package store

import (
	"context"
	"time"
)

func fillSentLists(ctx context.Context, tx *Tx) error {
	if err := needList.fillSent(ctx, tx); err != nil {
		return err
	}
	if err := outletList.fillSent(ctx, tx); err != nil {
		return err
	}
	if err := cabinetList.fillSent(ctx, tx); err != nil {
		return err
	}
	if err := lightList.fillSent(ctx, tx); err != nil {
		return err
	}
	if err := doorList.fillSent(ctx, tx); err != nil {
		return err
	}
	return airconList.fillSent(ctx, tx)
}

func (list clientList[I, L]) unfilledStates() string {
	return `SELECT st.case_id, EXISTS (SELECT 1 FROM share_links l WHERE l.kind = ? AND l.target_id = st.case_id AND l.revoked_at IS NULL AND l.sent_at IS NOT NULL)
		FROM ` + list.states + ` st WHERE st.sent_lines IS NULL`
}

func (list clientList[I, L]) fillSent(ctx context.Context, tx *Tx) error {
	delivered := map[int64]bool{}
	err := eachRow(ctx, tx, list.states, list.unfilledStates(), []any{list.share}, func(row rowScanner) error {
		var caseID int64
		var sent bool
		err := row.Scan(&caseID, &sent)
		delivered[caseID] = sent
		return err
	})
	if err != nil {
		return err
	}
	for caseID, sent := range delivered {
		state, err := list.load(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if state.everSent {
			continue
		}
		state.assumeSent(sent)
		if err := list.saveState(ctx, tx, caseID, state, false, formatTime(time.Now())); err != nil {
			return err
		}
	}
	return nil
}

func (state *clientListState[I, L]) assumeSent(delivered bool) {
	switch {
	case state.confirmed != nil && !delivered && state.needsConfirming(state.draft()):
		state.sent, state.everSent = state.confirmed.Lines, true
	case state.confirmed != nil || delivered:
		state.send()
	}
}
