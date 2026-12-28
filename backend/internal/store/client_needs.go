package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"
)

type NeedPriority string

const (
	NeedMust     NeedPriority = "must"
	NeedWant     NeedPriority = "want"
	NeedIfBudget NeedPriority = "budget"
	NeedFact     NeedPriority = "fact"
)

type NeedStatus string

const (
	NeedOpen    NeedStatus = "open"
	NeedPlanned NeedStatus = "planned"
	NeedSkipped NeedStatus = "skipped"
)

const (
	maxNeedTextRunes      = 200
	maxNeedSourceKeyRunes = 240
)

var _ clientListItem[NeedLine] = Need{}

var needList = clientList[Need, NeedLine]{
	items: "client_needs", states: "case_need_lists", confirmations: "client_need_confirmations", share: ShareNeeds,
	columns: `id, case_id, space, text, priority, client_note, added_by_client, status, skip_reason, source_key, needs_review, created_at`,
	scan:    scanNeed,
	restore: restoreNeed,
}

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

type NeedConfirmation = ListConfirmation[NeedLine]

type NeedIntake struct {
	Spaces    string          `json:"spaces"`
	Lifestyle IntakeLifestyle `json:"lifestyle"`
}

type NeedList struct {
	Needs         []Need             `json:"needs"`
	Awaiting      bool               `json:"awaiting"`
	Confirmations []NeedConfirmation `json:"confirmations"`
	Rooms         []string           `json:"rooms"`
	Intake        NeedIntake         `json:"intake"`
	SentLines     []NeedLine         `json:"sentLines,omitempty"`
	Ask           *ListAsk[NeedLine] `json:"ask,omitempty"`
	ListLink
}

type ClientNeeds = clientListView[NeedLine]

func validNeedPriority(priority NeedPriority) bool {
	return priority == NeedMust || priority == NeedWant || priority == NeedIfBudget || priority == NeedFact
}

func (input NeedInput) normalized() (NeedInput, error) {
	input.Space, input.Text = listSpace(input.Space), strings.TrimSpace(input.Text)
	if input.Text == "" {
		return input, fmt.Errorf("%w: need text is required", ErrInvalid)
	}
	if tooLong(input.Space, maxListSpaceRunes) || tooLong(input.Text, maxNeedTextRunes) || tooLong(input.SourceKey, maxNeedSourceKeyRunes) {
		return input, fmt.Errorf("%w: need is too long", ErrInvalid)
	}
	if !validNeedPriority(input.Priority) {
		return input, fmt.Errorf("%w: unknown need priority", ErrInvalid)
	}
	return input, nil
}

func (input NeedInput) sameAs(space, text string) bool {
	return foldedText(input.Space) == foldedText(space) && foldedText(input.Text) == foldedText(text)
}

func (need Need) itemID() int64 {
	return need.ID
}

func (need Need) line() NeedLine {
	return NeedLine{ID: need.ID, Space: need.Space, Text: need.Text, Priority: need.Priority, Note: need.ClientNote, AddedByClient: need.AddedByClient, SkipReason: need.SkipReason}
}

func (line NeedLine) lineID() int64 {
	return line.ID
}

func (line NeedLine) noteFromClient() string {
	return line.Note
}

func (line NeedLine) withNote(note string) NeedLine {
	line.Note = note
	return line
}

func (line NeedLine) agreedContent() string {
	return fmt.Sprintf("%d %q %q %q", line.ID, line.Space, line.Text, line.Priority)
}

func (line NeedLine) shownContent() string {
	return fmt.Sprintf("%s %q %q", line.agreedContent(), line.Note, line.SkipReason)
}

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

func (s *Store) listNeeds(ctx context.Context, scope caseScope) (byCase[Need], error) {
	return needList.itemsByCase(ctx, s, scope, func(need Need) int64 { return need.CaseID })
}

func (s *Store) listNeedConfirmations(ctx context.Context, scope caseScope) (byCase[NeedConfirmation], error) {
	return needList.confirmationsByCase(ctx, s, scope)
}

func (s *Store) CaseNeeds(ctx context.Context, caseID int64) (NeedList, error) {
	var list NeedList
	var state clientListState[Need, NeedLine]
	err := s.Together(ctx, append(needList.reads(s, caseID, &list.ListLink, &list.Needs, &list.Confirmations, &state),
		func(ctx context.Context) (err error) {
			list.Intake, err = s.needIntake(ctx, caseID)
			return err
		},
		func(ctx context.Context) (err error) {
			list.Rooms, err = s.roomsNamedInCase(ctx, caseID)
			return err
		})...)
	if err != nil {
		return NeedList{}, err
	}
	state.items, state.confirmed = list.Needs, latestConfirmation(list.Confirmations)
	list.Awaiting, list.SentLines = state.designerView()
	list.Ask = state.ask
	return list, nil
}

func (s *Store) needIntake(ctx context.Context, caseID int64) (NeedIntake, error) {
	var intake NeedIntake
	var lifestyle []byte
	err := s.db.QueryRowContext(ctx, `SELECT spaces, lifestyle FROM client_intakes WHERE case_id = ? AND submitted_at IS NOT NULL ORDER BY id DESC LIMIT 1`, caseID).Scan(&intake.Spaces, &lifestyle)
	if errors.Is(err, sql.ErrNoRows) {
		lifestyle = []byte("{}")
	} else if err != nil {
		return intake, fmt.Errorf("read intake answers: %w", err)
	}
	intake.Lifestyle, err = decodeIntakeLifestyle(lifestyle)
	return intake, err
}

func (s *Store) ClientNeeds(ctx context.Context, caseID int64) (ClientNeeds, error) {
	state, err := needList.load(ctx, s.db, caseID)
	return state.clientView(), err
}

func (s *Store) PreviewNeeds(ctx context.Context, caseID int64) (ClientNeeds, error) {
	state, err := needList.load(ctx, s.db, caseID)
	return state.preview(), err
}
