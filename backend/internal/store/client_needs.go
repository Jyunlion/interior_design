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

type NeedPriority string

const (
	NeedMust     NeedPriority = "must"
	NeedWant     NeedPriority = "want"
	NeedIfBudget NeedPriority = "budget"
)

type NeedStatus string

const (
	NeedOpen    NeedStatus = "open"
	NeedPlanned NeedStatus = "planned"
	NeedSkipped NeedStatus = "skipped"
)

const (
	maxNeeds              = 150
	maxNeedAdditions      = 20
	maxNeedConfirmations  = 100
	maxNeedSpaceRunes     = 20
	maxNeedTextRunes      = 200
	maxNeedSourceKeyRunes = 240
	defaultNeedSpace      = "全室"
)

type NeedInput struct {
	Space     string       `json:"space"`
	Text      string       `json:"text"`
	Priority  NeedPriority `json:"priority"`
	SourceKey string       `json:"sourceKey"`
}

type NeedsInput struct {
	Needs []NeedInput `json:"needs"`
}

type NeedStatusInput struct {
	Status NeedStatus `json:"status"`
	Reason string     `json:"reason"`
}

type Need struct {
	ID            int64        `json:"id"`
	CaseID        int64        `json:"-"`
	Space         string       `json:"space"`
	Text          string       `json:"text"`
	Priority      NeedPriority `json:"priority"`
	ClientNote    string       `json:"clientNote"`
	AddedByClient bool         `json:"addedByClient"`
	Status        NeedStatus   `json:"status"`
	SkipReason    string       `json:"skipReason"`
	SourceKey     string       `json:"sourceKey"`
	NeedsReview   bool         `json:"needsReview"`
	CreatedAt     time.Time    `json:"createdAt"`
}

type NeedLine struct {
	ID            int64        `json:"id"`
	Space         string       `json:"space"`
	Text          string       `json:"text"`
	Priority      NeedPriority `json:"priority"`
	Note          string       `json:"note"`
	AddedByClient bool         `json:"addedByClient"`
	SkipReason    string       `json:"skipReason"`
}

type NeedConfirmation struct {
	CaseID      int64      `json:"-"`
	Version     int        `json:"version"`
	Lines       []NeedLine `json:"lines"`
	ConfirmedAt time.Time  `json:"confirmedAt"`
	ConfirmedBy string     `json:"confirmedBy"`
}

type NeedsShare struct {
	Token            string
	SharedAt         *time.Time
	Awaiting         bool
	ChangedAt        *time.Time
	ConfirmedVersion int
	ConfirmedAt      *time.Time
	SelectionsReminder
}

type NeedIntake struct {
	Spaces    string          `json:"spaces"`
	Lifestyle IntakeLifestyle `json:"lifestyle"`
}

type NeedList struct {
	Needs         []Need             `json:"needs"`
	Awaiting      bool               `json:"awaiting"`
	Confirmations []NeedConfirmation `json:"confirmations"`
	ShareToken    string             `json:"shareToken"`
	SentAt        *time.Time         `json:"sentAt"`
	Rooms         []string           `json:"rooms"`
	Intake        NeedIntake         `json:"intake"`
}

type ClientNeeds struct {
	Lines     []NeedLine        `json:"lines"`
	Awaiting  bool              `json:"awaiting"`
	Seen      string            `json:"seen"`
	Confirmed *NeedConfirmation `json:"confirmed"`
}

func validNeedPriority(priority NeedPriority) bool {
	return priority == NeedMust || priority == NeedWant || priority == NeedIfBudget
}

func (input NeedInput) normalized() (NeedInput, error) {
	input.Space, input.Text = strings.TrimSpace(input.Space), strings.TrimSpace(input.Text)
	if input.Space == "" {
		input.Space = defaultNeedSpace
	}
	if input.Text == "" {
		return input, fmt.Errorf("%w: need text is required", ErrInvalid)
	}
	if tooLong(input.Space, maxNeedSpaceRunes) || tooLong(input.Text, maxNeedTextRunes) || tooLong(input.SourceKey, maxNeedSourceKeyRunes) {
		return input, fmt.Errorf("%w: need is too long", ErrInvalid)
	}
	if !validNeedPriority(input.Priority) {
		return input, fmt.Errorf("%w: unknown need priority", ErrInvalid)
	}
	return input, nil
}

func (input NeedInput) sameAs(space, text string) bool {
	return foldedNeed(input.Space) == foldedNeed(space) && foldedNeed(input.Text) == foldedNeed(text)
}

func foldedNeed(text string) string {
	return strings.ToLower(strings.Join(strings.Fields(text), ""))
}

func (need Need) line() NeedLine {
	return NeedLine{ID: need.ID, Space: need.Space, Text: need.Text, Priority: need.Priority, Note: need.ClientNote, AddedByClient: need.AddedByClient, SkipReason: need.SkipReason}
}

func needLines(needs []Need) []NeedLine {
	lines := make([]NeedLine, len(needs))
	for i, need := range needs {
		lines[i] = need.line()
	}
	return lines
}

func needsAwaiting(needs []Need, confirmed *NeedConfirmation) bool {
	if len(needs) == 0 {
		return false
	}
	if confirmed == nil || len(confirmed.Lines) != len(needs) {
		return true
	}
	return slices.ContainsFunc(needs, func(need Need) bool {
		return !slices.ContainsFunc(confirmed.Lines, func(line NeedLine) bool {
			return line.ID == need.ID && line.Space == need.Space && line.Text == need.Text && line.Priority == need.Priority
		})
	})
}

func needsFingerprint(needs []Need, confirmed *NeedConfirmation) string {
	var content strings.Builder
	if confirmed != nil {
		_, _ = fmt.Fprintf(&content, "after version %d", confirmed.Version)
	}
	for _, need := range needs {
		_, _ = fmt.Fprintf(&content, "\n%d %q %q %q %q %q", need.ID, need.Space, need.Text, need.Priority, need.ClientNote, need.SkipReason)
	}
	sum := sha256.Sum256([]byte(content.String()))
	return hex.EncodeToString(sum[:16])
}

const needColumns = `id, case_id, space, text, priority, client_note, added_by_client, status, skip_reason, source_key, needs_review, created_at`

func scanNeed(row rowScanner) (Need, error) {
	var need Need
	var createdAt string
	err := row.Scan(&need.ID, &need.CaseID, &need.Space, &need.Text, &need.Priority, &need.ClientNote, &need.AddedByClient, &need.Status, &need.SkipReason,
		&need.SourceKey, &need.NeedsReview, &createdAt)
	if err != nil {
		return Need{}, err
	}
	need.CreatedAt = mustParseTime(createdAt)
	return need, nil
}

func queryNeeds(ctx context.Context, q queryer, filter string, args ...any) ([]Need, error) {
	needs := []Need{}
	err := eachRow(ctx, q, "client needs", `SELECT `+needColumns+` FROM client_needs WHERE `+filter+` ORDER BY case_id, id`, args, func(row rowScanner) error {
		need, err := scanNeed(row)
		needs = append(needs, need)
		return err
	})
	return needs, err
}

func queryNeedConfirmations(ctx context.Context, q queryer, filter string, args ...any) ([]NeedConfirmation, error) {
	confirmations := []NeedConfirmation{}
	err := eachRow(ctx, q, "need confirmations",
		`SELECT case_id, version, lines, confirmed_at, confirmed_by FROM client_need_confirmations WHERE `+filter, args, func(row rowScanner) error {
			var confirmation NeedConfirmation
			var lines, confirmedAt string
			if err := row.Scan(&confirmation.CaseID, &confirmation.Version, &lines, &confirmedAt, &confirmation.ConfirmedBy); err != nil {
				return err
			}
			if err := json.Unmarshal([]byte(lines), &confirmation.Lines); err != nil {
				return fmt.Errorf("decode need confirmation: %w", err)
			}
			confirmation.ConfirmedAt = mustParseTime(confirmedAt)
			confirmations = append(confirmations, confirmation)
			return nil
		})
	return confirmations, err
}

type needState struct {
	needs     []Need
	confirmed *NeedConfirmation
}

func (state needState) awaiting() bool {
	return needsAwaiting(state.needs, state.confirmed)
}

func loadNeedState(ctx context.Context, q queryer, caseID int64) (needState, error) {
	needs, err := queryNeeds(ctx, q, `case_id = ?`, caseID)
	if err != nil {
		return needState{}, err
	}
	confirmations, err := queryNeedConfirmations(ctx, q, `case_id = ? ORDER BY version DESC LIMIT 1`, caseID)
	if err != nil {
		return needState{}, err
	}
	return needState{needs: needs, confirmed: latestConfirmation(confirmations)}, nil
}

func (s *Store) listNeeds(ctx context.Context, scope caseScope) (byCase[Need], error) {
	where, args := scope.filter("case_id")
	needs, err := queryNeeds(ctx, s.db, where, args...)
	return groupByCase(needs, func(need Need) int64 { return need.CaseID }), err
}

func (s *Store) listNeedConfirmations(ctx context.Context, scope caseScope) (byCase[NeedConfirmation], error) {
	where, args := scope.filter("case_id")
	confirmations, err := queryNeedConfirmations(ctx, s.db, where+` ORDER BY case_id, version DESC`, args...)
	return groupByCase(confirmations, func(confirmation NeedConfirmation) int64 { return confirmation.CaseID }), err
}

func (s *Store) CaseNeeds(ctx context.Context, caseID int64) (NeedList, error) {
	list := NeedList{Rooms: []string{}}
	var spaces string
	var lifestyle []byte
	var sentAt sql.NullString
	err := s.db.QueryRowContext(ctx, `SELECT COALESCE(l.token, ''), l.sent_at, COALESCE(i.spaces, ''), COALESCE(i.lifestyle, '{}') FROM cases c
		LEFT JOIN LATERAL (SELECT token, sent_at FROM share_links WHERE kind = ? AND target_id = c.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) l ON true
		LEFT JOIN LATERAL (SELECT spaces, lifestyle FROM client_intakes WHERE case_id = c.id AND submitted_at IS NOT NULL ORDER BY id DESC LIMIT 1) i ON true
		WHERE c.id = ?`, ShareNeeds, caseID).Scan(&list.ShareToken, &sentAt, &spaces, &lifestyle)
	if err != nil {
		return NeedList{}, notFoundIfNoRows(err)
	}
	list.SentAt, list.Intake.Spaces = parseTime(sentAt), spaces
	if list.Intake.Lifestyle, err = decodeIntakeLifestyle(lifestyle); err != nil {
		return NeedList{}, err
	}
	if list.Needs, err = queryNeeds(ctx, s.db, `case_id = ?`, caseID); err != nil {
		return NeedList{}, err
	}
	if list.Confirmations, err = queryNeedConfirmations(ctx, s.db, `case_id = ? ORDER BY version DESC`, caseID); err != nil {
		return NeedList{}, err
	}
	list.Awaiting = needsAwaiting(list.Needs, latestConfirmation(list.Confirmations))
	err = eachRow(ctx, s.db, "measured rooms", `SELECT name FROM case_measurements WHERE case_id = ? AND name <> '' ORDER BY position, id`, []any{caseID}, func(row rowScanner) error {
		var name string
		err := row.Scan(&name)
		if !slices.Contains(list.Rooms, name) {
			list.Rooms = append(list.Rooms, name)
		}
		return err
	})
	return list, err
}

func latestConfirmation(newestFirst []NeedConfirmation) *NeedConfirmation {
	if len(newestFirst) == 0 {
		return nil
	}
	return &newestFirst[0]
}

func (s *Store) ClientNeeds(ctx context.Context, caseID int64) (ClientNeeds, error) {
	state, err := loadNeedState(ctx, s.db, caseID)
	if err != nil {
		return ClientNeeds{}, err
	}
	return ClientNeeds{Lines: needLines(state.needs), Awaiting: state.awaiting(), Seen: needsFingerprint(state.needs, state.confirmed), Confirmed: state.confirmed}, nil
}
