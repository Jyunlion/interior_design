package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
)

const (
	maxListAskRunes       = 500
	maxListAskJoinedRunes = 4000
)

type ListAsk[L any] struct {
	Message  string    `json:"message"`
	Lines    []L       `json:"lines"`
	LineIDs  []int64   `json:"lineIds"`
	AskedAt  time.Time `json:"askedAt"`
	AskedBy  string    `json:"askedBy"`
	Answered bool      `json:"answered"`
}

type CaseListAsk struct {
	CaseID     int64           `json:"-"`
	List       ShareKind       `json:"list"`
	Message    string          `json:"message"`
	Lines      json.RawMessage `json:"lines"`
	AskedAt    time.Time       `json:"askedAt"`
	AskedBy    string          `json:"askedBy"`
	AnsweredAt *time.Time      `json:"answeredAt"`
	SettledAt  *time.Time      `json:"settledAt"`
}

func unansweredAsk(kind ShareKind, caseID string) string {
	return `EXISTS (SELECT 1 FROM client_list_asks r WHERE r.case_id = ` + caseID + ` AND r.list = '` + string(kind) + `' AND r.settled_at IS NULL AND r.answered_at IS NULL)`
}

func unsettledAsk(kind ShareKind, caseID string) string {
	return `COALESCE((SELECT json_build_object('message', r.message, 'lines', r.lines::json, 'lineIds', r.line_ids::json, 'askedAt', r.asked_at, 'askedBy', r.asked_by, 'answered', r.answered_at IS NOT NULL)::text
		FROM client_list_asks r WHERE r.case_id = ` + caseID + ` AND r.list = '` + string(kind) + `' AND r.settled_at IS NULL), '')`
}

func (state *clientListState[I, L]) readAsk(ask string) error {
	if ask == "" {
		return nil
	}
	state.ask = &ListAsk[L]{}
	if err := json.Unmarshal([]byte(ask), state.ask); err != nil {
		return fmt.Errorf("decode list ask: %w", err)
	}
	return nil
}

func (state clientListState[I, L]) asked() bool {
	return state.ask != nil && !state.ask.Answered
}

func (ask *ListAsk[L]) onceAnswered() *ListAsk[L] {
	if ask == nil {
		return nil
	}
	answered := *ask
	answered.Answered = true
	return &answered
}

func (list clientList[I, L]) askChange(ctx context.Context, s *Store, caseID int64, by Requester, message string, reply listReply, add listAdditions[I, L]) error {
	message = strings.TrimSpace(message)
	if tooLong(message, maxListAskRunes) {
		return fmt.Errorf("%w: change message is too long", ErrInvalid)
	}
	return list.answer(ctx, s, caseID, by, reply, add, func(tx *Tx, state *clientListState[I, L], written []int64, name, now string) error {
		if message == "" && len(written) == 0 {
			return fmt.Errorf("%w: say what to change", ErrInvalid)
		}
		if state.asked() {
			message = joinedMessage(state.ask.Message, message)
			for _, id := range state.ask.LineIDs {
				if !slices.Contains(written, id) {
					written = append(written, id)
				}
			}
		}
		return list.saveAsk(ctx, tx, caseID, state, message, written, by, name, now)
	})
}

func joinedMessage(before, after string) string {
	joined := strings.TrimSpace(before + "\n" + after)
	if after == before || tooLong(joined, maxListAskJoinedRunes) {
		return after
	}
	return joined
}

func (list clientList[I, L]) saveAsk(ctx context.Context, tx *Tx, caseID int64, state *clientListState[I, L], message string, written []int64, by Requester, name, now string) error {
	lines, err := json.Marshal(state.sent)
	if err != nil {
		return fmt.Errorf("encode asked list: %w", err)
	}
	ids, err := json.Marshal(append([]int64{}, written...))
	if err != nil {
		return fmt.Errorf("encode asked lines: %w", err)
	}
	if !state.asked() {
		if err := list.settleAsk(ctx, tx, caseID, state, now); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO client_list_asks (case_id, list, message, lines, line_ids, asked_at, asked_by, asked_ip, asked_user_agent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT (case_id, list) WHERE settled_at IS NULL DO UPDATE SET message = excluded.message, lines = excluded.lines, line_ids = excluded.line_ids,
			asked_at = excluded.asked_at, asked_by = excluded.asked_by, asked_ip = excluded.asked_ip, asked_user_agent = excluded.asked_user_agent`,
		caseID, list.share, message, string(lines), string(ids), now, name, by.IP, by.UserAgent); err != nil {
		return fmt.Errorf("save list ask: %w", err)
	}
	state.ask = &ListAsk[L]{Message: message, Lines: slices.Clone(state.sent), LineIDs: written, AskedAt: mustParseTime(now), AskedBy: name}
	return nil
}

func (list clientList[I, L]) answerAsk(ctx context.Context, tx *Tx, caseID int64, state *clientListState[I, L], now string) error {
	if !state.asked() {
		return nil
	}
	tx.later(`UPDATE client_list_asks SET answered_at = ? WHERE case_id = ? AND list = ? AND settled_at IS NULL AND answered_at IS NULL`, now, caseID, list.share)
	state.ask = state.ask.onceAnswered()
	return nil
}

func (list clientList[I, L]) settleAsk(ctx context.Context, tx *Tx, caseID int64, state *clientListState[I, L], now string) error {
	if state.ask == nil {
		return nil
	}
	tx.later(`UPDATE client_list_asks SET settled_at = ? WHERE case_id = ? AND list = ? AND settled_at IS NULL`, now, caseID, list.share)
	state.ask = nil
	return nil
}

func (s *Store) listClientListAsks(ctx context.Context, scope caseScope) (byCase[CaseListAsk], error) {
	where, args := scope.filter("case_id")
	asks := []CaseListAsk{}
	err := eachRow(ctx, s.db, "list asks", `SELECT case_id, list, message, lines, asked_at, asked_by, answered_at, settled_at FROM client_list_asks WHERE `+where+` ORDER BY case_id, id`, args, func(row rowScanner) error {
		var ask CaseListAsk
		var lines, askedAt string
		var answeredAt, settledAt sql.NullString
		if err := row.Scan(&ask.CaseID, &ask.List, &ask.Message, &lines, &askedAt, &ask.AskedBy, &answeredAt, &settledAt); err != nil {
			return err
		}
		ask.Lines, ask.AskedAt = json.RawMessage(lines), mustParseTime(askedAt)
		ask.AnsweredAt, ask.SettledAt = parseTime(answeredAt), parseTime(settledAt)
		asks = append(asks, ask)
		return nil
	})
	return groupByCase(asks, func(ask CaseListAsk) int64 { return ask.CaseID }), err
}
