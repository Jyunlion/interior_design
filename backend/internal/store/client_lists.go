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
	wholeHomeSpace       = "全室"
)

type clientListLine interface {
	agreedContent() string
	shownContent() string
}

type clientListItem[L clientListLine] interface {
	itemID() int64
	noteFromClient() string
	line() L
}

type clientList[I clientListItem[L], L clientListLine] struct {
	items, states, confirmations string
	columns                      string
	share                        ShareKind
	scan                         func(row rowScanner) (I, error)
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
	ChangedAt        *time.Time
	ConfirmedVersion int
	ConfirmedAt      *time.Time
	SelectionsReminder
}

type ListLink struct {
	ShareToken string     `json:"shareToken"`
	SentAt     *time.Time `json:"sentAt"`
}

type ListNoteInput struct {
	ID   int64  `json:"id"`
	Note string `json:"note"`
}

type clientListView[L any] struct {
	Lines     []L                  `json:"lines"`
	Awaiting  bool                 `json:"awaiting"`
	Seen      string               `json:"seen"`
	Confirmed *ListConfirmation[L] `json:"confirmed"`
}

type clientListState[I clientListItem[L], L clientListLine] struct {
	items     []I
	confirmed *ListConfirmation[L]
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

func (state clientListState[I, L]) lines() []L {
	lines := make([]L, len(state.items))
	for i, item := range state.items {
		lines[i] = item.line()
	}
	return lines
}

func (state clientListState[I, L]) awaiting() bool {
	if len(state.items) == 0 {
		return false
	}
	if state.confirmed == nil || len(state.confirmed.Lines) != len(state.items) {
		return true
	}
	agreed := map[string]bool{}
	for _, line := range state.confirmed.Lines {
		agreed[line.agreedContent()] = true
	}
	return slices.ContainsFunc(state.lines(), func(line L) bool { return !agreed[line.agreedContent()] })
}

func (state clientListState[I, L]) fingerprint() string {
	var content strings.Builder
	if state.confirmed != nil {
		_, _ = fmt.Fprintf(&content, "after version %d", state.confirmed.Version)
	}
	for _, line := range state.lines() {
		content.WriteString("\n" + line.shownContent())
	}
	return contentHash(content.String())
}

func contentHash(content string) string {
	sum := sha256.Sum256([]byte(content))
	return hex.EncodeToString(sum[:16])
}

func (state clientListState[I, L]) clientView() clientListView[L] {
	return clientListView[L]{Lines: state.lines(), Awaiting: state.awaiting(), Seen: state.fingerprint(), Confirmed: state.confirmed}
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
	confirmations, err := list.queryConfirmations(ctx, q, `case_id = ? ORDER BY version DESC LIMIT 1`, caseID)
	return clientListState[I, L]{items: items, confirmed: latestConfirmation(confirmations)}, err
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

func (list clientList[I, L]) link(ctx context.Context, s *Store, caseID int64) (ListLink, error) {
	var link ListLink
	var sentAt sql.NullString
	err := s.db.QueryRowContext(ctx, `SELECT COALESCE(l.token, ''), l.sent_at FROM cases c
		LEFT JOIN LATERAL (SELECT token, sent_at FROM share_links WHERE kind = ? AND target_id = c.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) l ON true
		WHERE c.id = ?`, list.share, caseID).Scan(&link.ShareToken, &sentAt)
	link.SentAt = parseTime(sentAt)
	return link, notFoundIfNoRows(err)
}

func (list clientList[I, L]) reads(s *Store, caseID int64, link *ListLink, items *[]I, confirmations *[]ListConfirmation[L]) []func(context.Context) error {
	return []func(context.Context) error{
		func(ctx context.Context) (err error) {
			*link, err = list.link(ctx, s, caseID)
			return err
		},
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

func listShareColumns(alias string) string {
	return strings.ReplaceAll(`@.token, @.sent_at, COALESCE(@_state.awaiting, FALSE), @_state.changed_at, @_state.reminded_at, COALESCE(@_state.remind_count, 0),
		COALESCE(@_done.version, 0), @_done.confirmed_at`, "@", alias)
}

func (list clientList[I, L]) shareJoins(alias string) string {
	return strings.ReplaceAll(`
		 LEFT JOIN LATERAL (SELECT token, sent_at FROM share_links WHERE kind = ? AND target_id = c.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) @ ON true
		 LEFT JOIN `+list.states+` @_state ON @_state.case_id = c.id
		 LEFT JOIN LATERAL (SELECT version, confirmed_at FROM `+list.confirmations+` WHERE case_id = c.id ORDER BY version DESC LIMIT 1) @_done ON true`, "@", alias)
}

type listShareScan struct {
	found                                          ListShare
	token, sharedAt, changedAt, remindedAt, doneAt sql.NullString
}

func (scan *listShareScan) targets() []any {
	return []any{&scan.token, &scan.sharedAt, &scan.found.Awaiting, &scan.changedAt, &scan.remindedAt, &scan.found.RemindCount, &scan.found.ConfirmedVersion, &scan.doneAt}
}

func (scan *listShareScan) share() ListShare {
	share := scan.found
	share.Token, share.SharedAt, share.ChangedAt = scan.token.String, parseTime(scan.sharedAt), parseTime(scan.changedAt)
	share.LastRemindedAt, share.ConfirmedAt = parseTime(scan.remindedAt), parseTime(scan.doneAt)
	return share
}
