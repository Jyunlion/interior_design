package store

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
)

const (
	maxListItems         = 150
	maxListAdditions     = 20
	maxListConfirmations = 100
	maxListSpaceRunes    = 20
	maxListNoteRunes     = 200
	maxListSourceCases   = 30
	wholeHomeSpace       = "全室"
)

type clientListLine[L any] interface {
	lineID() int64
	agreedContent() string
	shownContent() string
	noteFromClient() string
	withNote(note string) L
}

type requestableLine[L any] interface {
	clientListLine[L]
	sameItem(other L) bool
	requestedByClient() bool
	listedAs(id int64, byClient bool) L
}

type clientListItem[L clientListLine[L]] interface {
	itemID() int64
	line() L
}

type clientList[I clientListItem[L], L clientListLine[L]] struct {
	items, states, confirmations string
	columns                      string
	undecided                    string
	share                        ShareKind
	scan                         func(row rowScanner) (I, error)
	restore                      func(ctx context.Context, tx *Tx, caseID int64, line L, now string) error
	insert                       func(ctx context.Context, tx *Tx, caseID int64, lines []L, now string) ([]int64, error)
}

type ListSource struct {
	CaseID int64  `json:"caseId"`
	Name   string `json:"name"`
	Count  int    `json:"count"`
}

type clientListDetail[I clientListItem[L], L clientListLine[L]] struct {
	items         []I
	awaiting      bool
	confirmations []ListConfirmation[L]
	rooms         []string
	sentLines     []L
	ask           *ListAsk[L]
	link          ListLink
}

type ListConfirmation[L any] struct {
	CaseID      int64     `json:"-"`
	Version     int       `json:"version"`
	Lines       []L       `json:"lines"`
	ConfirmedAt time.Time `json:"confirmedAt"`
	ConfirmedBy string    `json:"confirmedBy"`
}

type ListShare struct {
	Token            string
	SharedAt         *time.Time
	Awaiting         bool
	Unsent           bool
	Asked            bool
	ChangedAt        *time.Time
	ConfirmedVersion int
	ConfirmedAt      *time.Time
	ConfirmedBy      string
	Rows             int
	Undecided        int
	SelectionsReminder
}

func (share ListShare) confirmedAsSent() bool {
	return share.ConfirmedAt != nil && !share.Awaiting && !share.Unsent && !share.Asked
}

func (share ListShare) Settled() bool {
	return share.confirmedAsSent() && share.Undecided == 0
}

func (share ListShare) NothingDecided() bool {
	return share.Rows > 0 && share.Undecided == share.Rows
}

func (share ListShare) LeftOpen() bool {
	waitsOnNothing := share.Awaiting && share.SharedAt != nil && !share.Unsent && !share.Asked && share.NothingDecided()
	return waitsOnNothing || (share.confirmedAsSent() && share.Undecided > 0)
}

type ListLink struct {
	ShareToken string     `json:"shareToken"`
	SentAt     *time.Time `json:"sentAt"`
	Unsent     bool       `json:"unsent"`
}

type ListNoteInput struct {
	ID   int64  `json:"id"`
	Note string `json:"note"`
}

type clientListView[L any] struct {
	Lines     []L                  `json:"lines"`
	Awaiting  bool                 `json:"awaiting"`
	Unsent    bool                 `json:"unsent,omitempty"`
	Drafting  bool                 `json:"-"`
	Seen      string               `json:"seen"`
	Confirmed *ListConfirmation[L] `json:"confirmed"`
	Ask       *ListAsk[L]          `json:"ask,omitempty"`
	Previous  []L                  `json:"previous,omitempty"`
}

type clientListState[I clientListItem[L], L clientListLine[L]] struct {
	items     []I
	confirmed *ListConfirmation[L]
	sent      []L
	everSent  bool
	replaced  []L
	ask       *ListAsk[L]
	itemsKept bool
}

func foldedText(text string) string {
	return strings.ToLower(strings.Join(strings.Fields(text), ""))
}

func listSpace(space string) string {
	if space = strings.TrimSpace(space); space != "" {
		return space
	}
	return wholeHomeSpace
}

func (state clientListState[I, L]) draft() []L {
	lines := make([]L, len(state.items))
	for i, item := range state.items {
		lines[i] = item.line()
	}
	return lines
}

func (state clientListState[I, L]) shown() []L {
	if state.everSent {
		return state.sent
	}
	return state.draft()
}

func sameAgreement[L clientListLine[L]](a, b []L) bool {
	if len(a) != len(b) {
		return false
	}
	agreed := map[string]bool{}
	for _, line := range a {
		agreed[line.agreedContent()] = true
	}
	return !slices.ContainsFunc(b, func(line L) bool { return !agreed[line.agreedContent()] })
}

func (state clientListState[I, L]) unsent() bool {
	if !state.everSent {
		return len(state.items) > 0
	}
	return !sameAgreement(state.sent, state.draft())
}

func (state clientListState[I, L]) awaiting() bool {
	return state.needsConfirming(state.shown())
}

func (state clientListState[I, L]) clientAwaited() bool {
	return state.everSent && state.awaiting() && !state.asked()
}

func (state clientListState[I, L]) needsConfirming(lines []L) bool {
	return len(lines) > 0 && (state.confirmed == nil || state.ask != nil || !sameAgreement(state.confirmed.Lines, lines))
}

func (state clientListState[I, L]) fingerprint() string {
	shown := state.fingerprintOf(state.shown())
	if state.asked() {
		return contentHash(fmt.Sprintf("%s asked at %s", shown, state.ask.AskedAt))
	}
	return shown
}

func (state clientListState[I, L]) fingerprintOf(lines []L) string {
	var content strings.Builder
	if state.confirmed != nil {
		_, _ = fmt.Fprintf(&content, "after version %d", state.confirmed.Version)
	}
	for _, line := range lines {
		content.WriteString("\n" + line.shownContent())
	}
	return contentHash(content.String())
}

func contentHash(content string) string {
	sum := sha256.Sum256([]byte(content))
	return hex.EncodeToString(sum[:16])
}

func (state clientListState[I, L]) clientView() clientListView[L] {
	return clientListView[L]{Lines: state.shown(), Awaiting: state.awaiting(), Drafting: state.unsent(), Seen: state.fingerprint(), Confirmed: state.confirmed, Ask: state.ask, Previous: state.beforeAnyAnswer(state.replaced)}
}

func (state clientListState[I, L]) beforeAnyAnswer(lines []L) []L {
	if state.confirmed != nil || state.ask != nil {
		return nil
	}
	return lines
}

func (state clientListState[I, L]) preview() clientListView[L] {
	if !state.unsent() {
		return state.clientView()
	}
	draft := state.draft()
	return clientListView[L]{Lines: draft, Awaiting: state.needsConfirming(draft), Unsent: true, Drafting: true, Seen: state.fingerprintOf(draft), Confirmed: state.confirmed, Ask: state.ask.onceAnswered(), Previous: state.beforeAnyAnswer(state.sent)}
}

func (state clientListState[I, L]) designerView() (awaiting bool, sentLines []L) {
	unsent := state.unsent()
	if unsent && state.everSent {
		sentLines = state.sent
	}
	return unsent || state.awaiting(), sentLines
}

func (state clientListState[I, L]) index(id int64) int {
	return slices.IndexFunc(state.items, func(item I) bool { return item.itemID() == id })
}

func (list clientList[I, L]) queryItems(ctx context.Context, q queryer, filter string, args ...any) ([]I, error) {
	items := []I{}
	err := eachRow(ctx, q, list.items, `SELECT `+list.columns+` FROM `+list.items+` WHERE `+filter+` ORDER BY case_id, id`, args, func(row rowScanner) error {
		item, err := list.scan(row)
		items = append(items, item)
		return err
	})
	return items, err
}

func (list clientList[I, L]) queryConfirmations(ctx context.Context, q queryer, filter string, args ...any) ([]ListConfirmation[L], error) {
	confirmations := []ListConfirmation[L]{}
	err := eachRow(ctx, q, list.confirmations,
		`SELECT case_id, version, lines, confirmed_at, confirmed_by FROM `+list.confirmations+` WHERE `+filter, args, func(row rowScanner) error {
			var confirmation ListConfirmation[L]
			var lines, confirmedAt string
			if err := row.Scan(&confirmation.CaseID, &confirmation.Version, &lines, &confirmedAt, &confirmation.ConfirmedBy); err != nil {
				return err
			}
			if err := json.Unmarshal([]byte(lines), &confirmation.Lines); err != nil {
				return fmt.Errorf("decode list confirmation: %w", err)
			}
			confirmation.ConfirmedAt = mustParseTime(confirmedAt)
			confirmations = append(confirmations, confirmation)
			return nil
		})
	return confirmations, err
}

func (list clientList[I, L]) load(ctx context.Context, q queryer, caseID int64) (clientListState[I, L], error) {
	items, err := list.queryItems(ctx, q, `case_id = ?`, caseID)
	if err != nil {
		return clientListState[I, L]{}, err
	}
	state := clientListState[I, L]{items: items}
	return state, list.loadAgreed(ctx, q, caseID, &state)
}

func (list clientList[I, L]) loadAgreed(ctx context.Context, q queryer, caseID int64, state *clientListState[I, L]) error {
	return eachRow(ctx, q, list.states, `SELECT COALESCE(st.sent_lines, ''), COALESCE(st.seen_lines, ''), `+unsettledAsk(list.share, "c.id")+`, COALESCE(done.version, 0), COALESCE(done.lines, ''), COALESCE(done.confirmed_at, ''), COALESCE(done.confirmed_by, '')
		FROM cases c LEFT JOIN `+list.states+` st ON st.case_id = c.id
		LEFT JOIN LATERAL (SELECT version, lines, confirmed_at, confirmed_by FROM `+list.confirmations+` WHERE case_id = c.id ORDER BY version DESC LIMIT 1) done ON true
		WHERE c.id = ?`, []any{caseID}, func(row rowScanner) error {
		var lines, seen, ask, confirmedLines, confirmedAt string
		confirmed := ListConfirmation[L]{CaseID: caseID}
		if err := row.Scan(&lines, &seen, &ask, &confirmed.Version, &confirmedLines, &confirmedAt, &confirmed.ConfirmedBy); err != nil {
			return err
		}
		if confirmedLines != "" {
			if err := json.Unmarshal([]byte(confirmedLines), &confirmed.Lines); err != nil {
				return fmt.Errorf("decode list confirmation: %w", err)
			}
			confirmed.ConfirmedAt, state.confirmed = mustParseTime(confirmedAt), &confirmed
		}
		if seen != "" {
			if err := json.Unmarshal([]byte(seen), &state.replaced); err != nil {
				return fmt.Errorf("decode replaced list: %w", err)
			}
		}
		if err := state.readAsk(ask); err != nil {
			return err
		}
		return state.readSent(lines)
	})
}

func (state *clientListState[I, L]) readSent(lines string) error {
	if lines == "" {
		return nil
	}
	state.everSent = true
	if err := json.Unmarshal([]byte(lines), &state.sent); err != nil {
		return fmt.Errorf("decode sent list: %w", err)
	}
	return nil
}

func (list clientList[I, L]) itemsByCase(ctx context.Context, s *Store, scope caseScope, caseOf func(I) int64) (byCase[I], error) {
	where, args := scope.filter("case_id")
	items, err := list.queryItems(ctx, s.db, where, args...)
	return groupByCase(items, caseOf), err
}

func (list clientList[I, L]) confirmationsByCase(ctx context.Context, s *Store, scope caseScope) (byCase[ListConfirmation[L]], error) {
	where, args := scope.filter("case_id")
	confirmations, err := list.queryConfirmations(ctx, s.db, where+` ORDER BY case_id, version DESC`, args...)
	return groupByCase(confirmations, func(confirmation ListConfirmation[L]) int64 { return confirmation.CaseID }), err
}

func (list clientList[I, L]) link(ctx context.Context, s *Store, caseID int64, link *ListLink, state *clientListState[I, L]) error {
	var sentAt sql.NullString
	var sentLines, ask string
	err := s.db.QueryRowContext(ctx, `SELECT COALESCE(l.token, ''), CASE WHEN COALESCE(st.unsent, FALSE) THEN NULL ELSE l.sent_at END, COALESCE(st.unsent, FALSE), COALESCE(st.sent_lines, ''), `+unsettledAsk(list.share, "c.id")+` FROM cases c
		LEFT JOIN LATERAL (SELECT token, sent_at FROM share_links WHERE kind = ? AND target_id = c.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) l ON true
		LEFT JOIN `+list.states+` st ON st.case_id = c.id
		WHERE c.id = ?`, list.share, caseID).Scan(&link.ShareToken, &sentAt, &link.Unsent, &sentLines, &ask)
	if err != nil {
		return notFoundIfNoRows(err)
	}
	link.SentAt = parseTime(sentAt)
	if err := state.readAsk(ask); err != nil {
		return err
	}
	return state.readSent(sentLines)
}

func (list clientList[I, L]) reads(s *Store, caseID int64, link *ListLink, items *[]I, confirmations *[]ListConfirmation[L], sent *clientListState[I, L]) []func(context.Context) error {
	return []func(context.Context) error{
		func(ctx context.Context) error { return list.link(ctx, s, caseID, link, sent) },
		func(ctx context.Context) (err error) {
			*items, err = list.queryItems(ctx, s.db, `case_id = ?`, caseID)
			return err
		},
		func(ctx context.Context) (err error) {
			*confirmations, err = list.queryConfirmations(ctx, s.db, `case_id = ? ORDER BY version DESC`, caseID)
			return err
		},
	}
}

func (list clientList[I, L]) detail(ctx context.Context, s *Store, caseID int64) (clientListDetail[I, L], error) {
	var found clientListDetail[I, L]
	var state clientListState[I, L]
	err := s.Together(ctx, append(list.reads(s, caseID, &found.link, &found.items, &found.confirmations, &state),
		func(ctx context.Context) (err error) {
			found.rooms, err = s.roomsNamedInCase(ctx, caseID)
			return err
		})...)
	if err != nil {
		return clientListDetail[I, L]{}, err
	}
	state.items, state.confirmed = found.items, latestConfirmation(found.confirmations)
	found.awaiting, found.sentLines = state.designerView()
	found.ask = state.ask
	return found, nil
}

func (list clientList[I, L]) sources(ctx context.Context, s *Store, caseID int64) ([]ListSource, error) {
	sources := []ListSource{}
	err := eachRow(ctx, s.db, "list sources", `SELECT c.id, c.name, COUNT(*) FROM `+list.items+` i JOIN `+realCases+` c ON c.id = i.case_id
		WHERE c.id <> ? GROUP BY c.id, c.name ORDER BY MAX(i.id) DESC LIMIT ?`, []any{caseID, maxListSourceCases}, func(row rowScanner) error {
		var source ListSource
		err := row.Scan(&source.CaseID, &source.Name, &source.Count)
		sources = append(sources, source)
		return err
	})
	return sources, err
}

func nullableInt(value sql.NullInt64) *int {
	if !value.Valid {
		return nil
	}
	number := int(value.Int64)
	return &number
}

func latestConfirmation[L any](newestFirst []ListConfirmation[L]) *ListConfirmation[L] {
	if len(newestFirst) == 0 {
		return nil
	}
	return &newestFirst[0]
}

func (s *Store) measuredRooms(ctx context.Context, caseID int64) ([]string, error) {
	return s.distinctNames(ctx, `SELECT name FROM case_measurements WHERE case_id = ? AND name <> '' ORDER BY position, id`, caseID)
}

func (s *Store) distinctNames(ctx context.Context, query string, args ...any) ([]string, error) {
	names := []string{}
	err := eachRow(ctx, s.db, "names", query, args, func(row rowScanner) error {
		var name string
		err := row.Scan(&name)
		if !slices.Contains(names, name) {
			names = append(names, name)
		}
		return err
	})
	return names, err
}

func (list clientList[I, L]) shareColumns(alias string) string {
	return strings.ReplaceAll(`@.token, @.sent_at, COALESCE(@_state.awaiting, FALSE), COALESCE(@_state.unsent, FALSE), `+unansweredAsk(list.share, "c.id")+`, @_state.changed_at, @_state.reminded_at, COALESCE(@_state.remind_count, 0),
		COALESCE(@_done.version, 0), @_done.confirmed_at, COALESCE(@_done.confirmed_by, ''), @_rows.listed, @_rows.undecided`, "@", alias)
}

func (list clientList[I, L]) shareJoins(alias string) string {
	return strings.ReplaceAll(`
		 LEFT JOIN LATERAL (SELECT token, sent_at FROM share_links WHERE kind = ? AND target_id = c.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) @ ON true
		 LEFT JOIN `+list.states+` @_state ON @_state.case_id = c.id
		 LEFT JOIN LATERAL (SELECT version, confirmed_at, confirmed_by FROM `+list.confirmations+` WHERE case_id = c.id ORDER BY version DESC LIMIT 1) @_done ON true
		 CROSS JOIN LATERAL (SELECT COUNT(*) AS listed, COUNT(*) FILTER (WHERE `+list.undecided+`) AS undecided FROM `+list.items+` WHERE case_id = c.id) @_rows`, "@", alias)
}

type listShareScan struct {
	found                                          ListShare
	token, sharedAt, changedAt, remindedAt, doneAt sql.NullString
}

func (scan *listShareScan) targets() []any {
	return []any{&scan.token, &scan.sharedAt, &scan.found.Awaiting, &scan.found.Unsent, &scan.found.Asked, &scan.changedAt, &scan.remindedAt, &scan.found.RemindCount, &scan.found.ConfirmedVersion, &scan.doneAt, &scan.found.ConfirmedBy, &scan.found.Rows, &scan.found.Undecided}
}

func (scan *listShareScan) share() ListShare {
	share := scan.found
	share.Token, share.SharedAt, share.ChangedAt = scan.token.String, parseTime(scan.sharedAt), parseTime(scan.changedAt)
	share.LastRemindedAt, share.ConfirmedAt = parseTime(scan.remindedAt), parseTime(scan.doneAt)
	return share
}
