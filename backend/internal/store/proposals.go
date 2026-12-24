package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

type ProposalStatus string

const (
	ProposalDraft     ProposalStatus = "draft"
	ProposalSent      ProposalStatus = "sent"
	ProposalConfirmed ProposalStatus = "confirmed"
	ProposalAsked     ProposalStatus = "asked"
)

const (
	maxProposalOptions   = 5
	maxProposalSections  = 12
	maxProposalColors    = 12
	maxProposalPhotos    = 150
	maxProposalNameRunes = 60
	maxProposalSpecRunes = 200
	maxProposalTextRunes = 1000
	maxProposalNoteRunes = 2000
)

var proposalColorHex = regexp.MustCompile(`^#[0-9a-f]{6}$`)

type ProposalColor struct {
	Name string `json:"name"`
	Hex  string `json:"hex"`
}

type ProposalItemInput struct {
	PhotoID int64  `json:"photoId"`
	Title   string `json:"title"`
	Spec    string `json:"spec"`

	Reaction string `json:"reaction"`
	Cover    bool   `json:"cover,omitempty"`
}

type ProposalSectionInput struct {
	Name        string              `json:"name"`
	Description string              `json:"description"`
	Colors      []ProposalColor     `json:"colors"`
	Items       []ProposalItemInput `json:"items"`
}

type ProposalOptionInput struct {
	Name        string                 `json:"name"`
	Description string                 `json:"description"`
	Sections    []ProposalSectionInput `json:"sections"`
}

type ProposalInput struct {
	Title        string                `json:"title"`
	DesignerNote string                `json:"designerNote"`
	Options      []ProposalOptionInput `json:"options"`
}

type ProposalItem struct {
	ID int64 `json:"id"`
	ProposalItemInput
	ReactionInPerson bool `json:"reactionInPerson,omitempty"`
}

type ProposalSection struct {
	ID          int64           `json:"id"`
	Name        string          `json:"name"`
	Description string          `json:"description"`
	Colors      []ProposalColor `json:"colors"`
	Items       []ProposalItem  `json:"items"`
}

type ProposalOption struct {
	ID          int64             `json:"id"`
	Name        string            `json:"name"`
	Description string            `json:"description"`
	Chosen      bool              `json:"chosen"`
	Sections    []ProposalSection `json:"sections"`

	ChosenInPerson bool `json:"chosenInPerson,omitempty"`
}

type Proposal struct {
	ID           int64            `json:"id"`
	CaseID       int64            `json:"caseId"`
	GroupID      int64            `json:"groupId"`
	Version      int              `json:"version"`
	Title        string           `json:"title"`
	DesignerNote string           `json:"designerNote,omitempty"`
	Status       ProposalStatus   `json:"status"`
	CreatedAt    time.Time        `json:"createdAt"`
	UpdatedAt    time.Time        `json:"updatedAt"`
	SentAt       *time.Time       `json:"sentAt"`
	ConfirmedAt  *time.Time       `json:"confirmedAt"`
	ConfirmedBy  string           `json:"confirmedBy"`
	AskedAt      *time.Time       `json:"askedAt"`
	AskedBy      string           `json:"askedBy"`
	Comment      string           `json:"comment"`
	InPersonAt   *time.Time       `json:"inPersonAt,omitempty"`
	Superseded   bool             `json:"superseded"`
	Options      []ProposalOption `json:"options"`
	ShareToken   string           `json:"shareToken,omitempty"`
	LatestID     int64            `json:"latestId,omitempty"`

	Revision *ProposalRevision `json:"revision,omitempty"`

	LastRemindedAt *time.Time `json:"lastRemindedAt,omitempty"`
	RemindCount    int        `json:"remindCount,omitempty"`
}

type ProposalBrief struct {
	ID             int64          `json:"id"`
	GroupID        int64          `json:"groupId"`
	LatestID       int64          `json:"latestId"`
	Title          string         `json:"title"`
	Version        int            `json:"version"`
	Status         ProposalStatus `json:"status"`
	SentAt         *time.Time     `json:"sentAt"`
	ConfirmedAt    *time.Time     `json:"confirmedAt"`
	ConfirmedBy    string         `json:"confirmedBy"`
	Option         string         `json:"option"`
	InPersonAt     *time.Time     `json:"inPersonAt"`
	InPersonOption string         `json:"inPersonOption"`
	LastRemindedAt *time.Time     `json:"lastRemindedAt"`
	RemindCount    int            `json:"remindCount"`
	ShareToken     string         `json:"shareToken"`
}

func (p Proposal) ForClient() Proposal {
	p.DesignerNote = ""
	p.ShareToken = ""
	p.LatestID = 0
	p.Revision = p.Revision.forClient()
	p.LastRemindedAt = nil
	p.RemindCount = 0
	return p.withoutInPerson()
}

func proposalOptionName(index int) string {
	return fmt.Sprintf("方案 %c", 'A'+index)
}

func tooLong(text string, limit int) bool {
	return utf8.RuneCountInString(text) > limit
}

func (input ProposalInput) normalized() (ProposalInput, error) {
	input.Title = strings.TrimSpace(input.Title)
	input.DesignerNote = strings.TrimSpace(input.DesignerNote)
	if input.Title == "" {
		return input, fmt.Errorf("%w: proposal title is required", ErrInvalid)
	}
	if len(input.Options) == 0 || len(input.Options) > maxProposalOptions {
		return input, fmt.Errorf("%w: a proposal needs 1 to 5 options", ErrInvalid)
	}
	long := tooLong(input.Title, maxProposalNameRunes) || tooLong(input.DesignerNote, maxProposalNoteRunes)
	photos := 0
	covered := false
	options := make([]ProposalOptionInput, len(input.Options))
	for i, option := range input.Options {
		normalized, err := option.normalized(i)
		if err != nil {
			return input, err
		}
		for _, section := range normalized.Sections {
			photos += len(section.Items)
			for k := range section.Items {
				item := &section.Items[k]
				item.Cover = item.Cover && !covered
				covered = covered || item.Cover
			}
		}
		options[i] = normalized
	}
	input.Options = options
	if long {
		return input, fmt.Errorf("%w: proposal text is too long", ErrInvalid)
	}
	if photos > maxProposalPhotos {
		return input, fmt.Errorf("%w: too many proposal photos", ErrInvalid)
	}
	return input, nil
}

func (option ProposalOptionInput) normalized(index int) (ProposalOptionInput, error) {
	option.Name = strings.TrimSpace(option.Name)
	option.Description = strings.TrimSpace(option.Description)
	if option.Name == "" {
		option.Name = proposalOptionName(index)
	}
	if tooLong(option.Name, maxProposalNameRunes) || tooLong(option.Description, maxProposalTextRunes) {
		return option, fmt.Errorf("%w: proposal text is too long", ErrInvalid)
	}
	if len(option.Sections) > maxProposalSections {
		return option, fmt.Errorf("%w: too many proposal sections", ErrInvalid)
	}
	sections := make([]ProposalSectionInput, len(option.Sections))
	for i, section := range option.Sections {
		normalized, err := section.normalized()
		if err != nil {
			return option, err
		}
		sections[i] = normalized
	}
	option.Sections = sections
	return option, nil
}

func (section ProposalSectionInput) normalized() (ProposalSectionInput, error) {
	section.Name = strings.TrimSpace(section.Name)
	section.Description = strings.TrimSpace(section.Description)
	if tooLong(section.Name, maxProposalNameRunes) || tooLong(section.Description, maxProposalTextRunes) {
		return section, fmt.Errorf("%w: proposal text is too long", ErrInvalid)
	}
	if len(section.Colors) > maxProposalColors {
		return section, fmt.Errorf("%w: too many proposal colors", ErrInvalid)
	}
	colors := make([]ProposalColor, len(section.Colors))
	for i, color := range section.Colors {
		color = ProposalColor{Name: strings.TrimSpace(color.Name), Hex: strings.ToLower(strings.TrimSpace(color.Hex))}
		if !proposalColorHex.MatchString(color.Hex) {
			return section, fmt.Errorf("%w: proposal color must be #rrggbb", ErrInvalid)
		}
		if tooLong(color.Name, maxProposalNameRunes) {
			return section, fmt.Errorf("%w: proposal text is too long", ErrInvalid)
		}
		colors[i] = color
	}
	items := make([]ProposalItemInput, len(section.Items))
	for i, item := range section.Items {
		item.Title = strings.TrimSpace(item.Title)
		item.Spec = strings.TrimSpace(item.Spec)
		if tooLong(item.Title, maxProposalNameRunes) || tooLong(item.Spec, maxProposalSpecRunes) {
			return section, fmt.Errorf("%w: proposal text is too long", ErrInvalid)
		}
		if !knownProposalReaction(item.Reaction) {
			return section, fmt.Errorf("%w: unknown proposal reaction", ErrInvalid)
		}
		items[i] = item
	}
	section.Colors, section.Items = colors, items
	return section, nil
}

const newerSentProposal = `EXISTS (SELECT 1 FROM design_proposals newer WHERE newer.group_id = p.group_id AND newer.version > p.version AND newer.sent_at IS NOT NULL)`

const latestProposalID = `(SELECT id FROM design_proposals latest WHERE latest.group_id = p.group_id ORDER BY latest.version DESC LIMIT 1)`

const proposalColumns = `p.id, p.case_id, p.group_id, p.version, p.title, p.designer_note, p.status, p.created_at, p.updated_at, p.sent_at,
	p.confirmed_at, p.confirmed_by, p.asked_at, p.asked_by, p.client_comment, p.in_person_at, p.last_reminded_at, p.remind_count, ` + newerSentProposal + `,
	COALESCE((SELECT token FROM share_links l WHERE l.kind = '` + string(ShareProposal) + `' AND l.target_id = p.id AND l.revoked_at IS NULL ORDER BY l.created_at DESC LIMIT 1), ''),
	` + latestProposalID

const schemeName = `CASE WHEN o.name ~ '^方案 [A-Z]$' AND NOT EXISTS (SELECT 1 FROM design_proposal_options other WHERE other.proposal_id = o.proposal_id AND other.id <> o.id) THEN '' ELSE o.name END`

const clientProposalBriefs = `(SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.id, 'groupId', p.group_id, 'latestId', ` + latestProposalID + `, 'title', p.title, 'version', p.version, 'status', p.status, 'sentAt', p.sent_at,
	'confirmedAt', p.confirmed_at, 'confirmedBy', p.confirmed_by, 'option', (SELECT ` + schemeName + ` FROM design_proposal_options o WHERE o.proposal_id = p.id AND o.chosen LIMIT 1), 'inPersonAt', p.in_person_at, 'inPersonOption', (SELECT ` + schemeName + ` FROM design_proposal_options o WHERE o.proposal_id = p.id AND o.chosen_in_person LIMIT 1), 'lastRemindedAt', p.last_reminded_at, 'remindCount', p.remind_count, 'shareToken', pl.token) ORDER BY p.group_id, p.version), '[]')::text
	FROM design_proposals p
	JOIN LATERAL (SELECT token FROM share_links WHERE kind = '` + string(ShareProposal) + `' AND target_id = p.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) pl ON true
	WHERE p.case_id = c.id AND ((p.status IN ('` + string(ProposalSent) + `', '` + string(ProposalAsked) + `') AND NOT ` + newerSentProposal + `)
	   OR (p.status = '` + string(ProposalConfirmed) + `' AND NOT EXISTS (SELECT 1 FROM design_proposals later
	        WHERE later.group_id = p.group_id AND later.version > p.version AND later.confirmed_at IS NOT NULL))))`

func scanProposal(row rowScanner) (Proposal, error) {
	var proposal Proposal
	var createdAt, updatedAt string
	var sentAt, confirmedAt, askedAt, inPersonAt, remindedAt sql.NullString
	err := row.Scan(&proposal.ID, &proposal.CaseID, &proposal.GroupID, &proposal.Version, &proposal.Title, &proposal.DesignerNote, &proposal.Status,
		&createdAt, &updatedAt, &sentAt, &confirmedAt, &proposal.ConfirmedBy, &askedAt, &proposal.AskedBy, &proposal.Comment, &inPersonAt, &remindedAt, &proposal.RemindCount,
		&proposal.Superseded, &proposal.ShareToken, &proposal.LatestID)
	if err != nil {
		return Proposal{}, err
	}
	proposal.CreatedAt = mustParseTime(createdAt)
	proposal.UpdatedAt = mustParseTime(updatedAt)
	proposal.SentAt = parseTime(sentAt)
	proposal.ConfirmedAt = parseTime(confirmedAt)
	proposal.AskedAt = parseTime(askedAt)
	proposal.InPersonAt = parseTime(inPersonAt)
	proposal.LastRemindedAt = parseTime(remindedAt)
	proposal.Options = []ProposalOption{}
	return proposal, nil
}

func proposalItemsBySection(ctx context.Context, q queryer, where string, args []any) (map[int64][]ProposalItem, error) {
	bySection := map[int64][]ProposalItem{}
	err := eachRow(ctx, q, "proposal items",
		`SELECT i.section_id, i.id, i.photo_id, i.title, i.spec, i.reaction, i.reaction_in_person, i.cover FROM design_proposal_items i
		 JOIN design_proposal_sections s ON s.id = i.section_id JOIN design_proposal_options o ON o.id = s.option_id
		 JOIN design_proposals p ON p.id = o.proposal_id WHERE `+where+` ORDER BY i.section_id, i.position`, args,
		func(row rowScanner) error {
			var sectionID int64
			var item ProposalItem
			if err := row.Scan(&sectionID, &item.ID, &item.PhotoID, &item.Title, &item.Spec, &item.Reaction, &item.ReactionInPerson, &item.Cover); err != nil {
				return err
			}
			bySection[sectionID] = append(bySection[sectionID], item)
			return nil
		})
	return bySection, err
}

func proposalSectionsByOption(ctx context.Context, q queryer, where string, args []any) (map[int64][]ProposalSection, error) {
	items, err := proposalItemsBySection(ctx, q, where, args)
	if err != nil {
		return nil, err
	}
	byOption := map[int64][]ProposalSection{}
	err = eachRow(ctx, q, "proposal sections",
		`SELECT s.option_id, s.id, s.name, s.description, s.colors FROM design_proposal_sections s
		 JOIN design_proposal_options o ON o.id = s.option_id JOIN design_proposals p ON p.id = o.proposal_id
		 WHERE `+where+` ORDER BY s.option_id, s.position`, args,
		func(row rowScanner) error {
			var optionID int64
			var colors string
			section := ProposalSection{Colors: []ProposalColor{}, Items: []ProposalItem{}}
			if err := row.Scan(&optionID, &section.ID, &section.Name, &section.Description, &colors); err != nil {
				return err
			}
			if err := json.Unmarshal([]byte(colors), &section.Colors); err != nil {
				return fmt.Errorf("decode proposal colors: %w", err)
			}
			section.Items = append(section.Items, items[section.ID]...)
			byOption[optionID] = append(byOption[optionID], section)
			return nil
		})
	return byOption, err
}

func proposalOptionsByProposal(ctx context.Context, q queryer, where string, args []any) (map[int64][]ProposalOption, error) {
	sections, err := proposalSectionsByOption(ctx, q, where, args)
	if err != nil {
		return nil, err
	}
	byProposal := map[int64][]ProposalOption{}
	err = eachRow(ctx, q, "proposal options",
		`SELECT o.proposal_id, o.id, o.name, o.description, o.chosen, o.chosen_in_person FROM design_proposal_options o
		 JOIN design_proposals p ON p.id = o.proposal_id WHERE `+where+` ORDER BY o.proposal_id, o.position`, args,
		func(row rowScanner) error {
			var proposalID int64
			option := ProposalOption{Sections: []ProposalSection{}}
			if err := row.Scan(&proposalID, &option.ID, &option.Name, &option.Description, &option.Chosen, &option.ChosenInPerson); err != nil {
				return err
			}
			option.Sections = append(option.Sections, sections[option.ID]...)
			byProposal[proposalID] = append(byProposal[proposalID], option)
			return nil
		})
	return byProposal, err
}

func queryProposals(ctx context.Context, q queryer, where string, args ...any) ([]Proposal, error) {
	options, err := proposalOptionsByProposal(ctx, q, where, args)
	if err != nil {
		return nil, err
	}
	proposals := []Proposal{}
	err = eachRow(ctx, q, "proposals",
		`SELECT `+proposalColumns+` FROM design_proposals p WHERE `+where+` ORDER BY p.group_id DESC, p.version DESC`, args,
		func(row rowScanner) error {
			proposal, err := scanProposal(row)
			if err != nil {
				return err
			}
			proposal.Options = append(proposal.Options, options[proposal.ID]...)
			proposals = append(proposals, proposal)
			return nil
		})
	return proposals, err
}

func (s *Store) ListProposals(ctx context.Context, caseID int64) ([]Proposal, error) {
	return listOfCase(ctx, s, caseID, s.listProposals)
}

func (s *Store) listProposals(ctx context.Context, scope caseScope) (byCase[Proposal], error) {
	where, args := scope.filter("p.case_id")
	proposals, err := queryProposals(ctx, s.db, where, args...)
	return groupByCase(proposals, func(proposal Proposal) int64 { return proposal.CaseID }), err
}

func (s *Store) GetProposal(ctx context.Context, id int64) (Proposal, error) {
	proposals, err := queryProposals(ctx, s.db, `p.id = ?`, id)
	if err != nil {
		return Proposal{}, err
	}
	if len(proposals) == 0 {
		return Proposal{}, ErrNotFound
	}
	proposal := proposals[0]
	proposal.Revision, err = s.proposalRevision(ctx, proposal)
	return proposal, err
}

func (s *Store) LatestSentProposal(ctx context.Context, groupID int64) (ProposalBrief, error) {
	var brief ProposalBrief
	err := s.db.QueryRowContext(ctx,
		`SELECT id, version FROM design_proposals WHERE group_id = ? AND sent_at IS NOT NULL ORDER BY version DESC LIMIT 1`, groupID).Scan(&brief.ID, &brief.Version)
	if err != nil {
		return ProposalBrief{}, notFoundIfNoRows(err)
	}
	brief.ShareToken = activeShareToken(ctx, s.db, ShareProposal, brief.ID)
	return brief, nil
}

func (s *Store) ProposalPhotoVisible(ctx context.Context, proposalID, photoID int64) bool {
	var found bool
	err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM design_proposal_items i JOIN design_proposal_sections s ON s.id = i.section_id
		   JOIN design_proposal_options o ON o.id = s.option_id WHERE o.proposal_id = ? AND i.photo_id = ?)`, proposalID, photoID).Scan(&found)
	return err == nil && found
}

type proposalState struct {
	id           int64
	caseID       int64
	groupID      int64
	status       ProposalStatus
	inPerson     bool
	superseded   bool
	latestID     int64
	latestStatus ProposalStatus
	nextVersion  int
}

func lockProposal(ctx context.Context, tx *Tx, id int64) (proposalState, error) {
	state := proposalState{id: id}
	if err := tx.QueryRowContext(ctx, `SELECT case_id, group_id FROM design_proposals WHERE id = ?`, id).Scan(&state.caseID, &state.groupID); err != nil {
		return state, notFoundIfNoRows(err)
	}
	if _, err := tx.ExecContext(ctx, `SELECT id FROM design_proposals WHERE group_id = ? ORDER BY version FOR UPDATE`, state.groupID); err != nil {
		return state, fmt.Errorf("lock proposal versions: %w", err)
	}
	found := false
	err := eachRow(ctx, tx, "proposal versions",
		`SELECT id, version, status, sent_at IS NOT NULL, in_person_at IS NOT NULL FROM design_proposals WHERE group_id = ? ORDER BY version`, []any{state.groupID},
		func(row rowScanner) error {
			var versionID int64
			var version int
			var status ProposalStatus
			var sent, inPerson bool
			if err := row.Scan(&versionID, &version, &status, &sent, &inPerson); err != nil {
				return err
			}
			if versionID == id {
				state.status, state.inPerson, found = status, inPerson, true
			} else if found && sent {
				state.superseded = true
			}
			state.latestID, state.latestStatus, state.nextVersion = versionID, status, version+1
			return nil
		})
	if err == nil && !found {
		return state, ErrNotFound
	}
	return state, err
}

func (s *Store) CreateProposal(ctx context.Context, caseID int64, input ProposalInput) (Proposal, error) {
	input, err := input.normalized()
	if err != nil {
		return Proposal{}, err
	}
	var id int64
	err = s.inTx(ctx, func(tx *Tx) error {
		if err := ensureCaseExists(ctx, tx, caseID); err != nil {
			return err
		}
		id, err = insertProposal(ctx, tx, caseID, 0, 1, input, s.timestamp())
		return err
	})
	if err != nil {
		return Proposal{}, err
	}
	return s.GetProposal(ctx, id)
}

func insertProposal(ctx context.Context, tx *Tx, caseID, groupID int64, version int, input ProposalInput, now string) (int64, error) {
	var id int64
	err := tx.QueryRowContext(ctx,
		`INSERT INTO design_proposals (case_id, group_id, version, title, designer_note, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		caseID, groupID, version, input.Title, input.DesignerNote, ProposalDraft, now, now).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("insert proposal: %w", err)
	}
	if groupID == 0 {
		if _, err := tx.ExecContext(ctx, `UPDATE design_proposals SET group_id = id WHERE id = ?`, id); err != nil {
			return 0, fmt.Errorf("start proposal versions: %w", err)
		}
	}
	if err := insertProposalContent(ctx, tx, caseID, id, input.Options); err != nil {
		return 0, err
	}
	return id, touchCase(ctx, tx, caseID, now)
}

type proposalRows struct {
	parents      []int64
	positions    []int64
	names        []string
	descriptions []string
}

func (rows *proposalRows) add(parent int64, position int, name, description string) {
	rows.parents = append(rows.parents, parent)
	rows.positions = append(rows.positions, int64(position))
	rows.names = append(rows.names, name)
	rows.descriptions = append(rows.descriptions, description)
}

func insertProposalContent(ctx context.Context, tx *Tx, caseID, proposalID int64, options []ProposalOptionInput) error {
	var optionRows proposalRows
	for i, option := range options {
		optionRows.add(proposalID, i, option.Name, option.Description)
	}
	optionIDs, err := insertProposalRows(ctx, tx,
		`INSERT INTO design_proposal_options (proposal_id, position, name, description)
		 SELECT * FROM unnest(CAST(? AS BIGINT[]), CAST(? AS INTEGER[]), CAST(? AS TEXT[]), CAST(? AS TEXT[])) RETURNING id, proposal_id, position`,
		optionRows.parents, optionRows.positions, optionRows.names, optionRows.descriptions)
	if err != nil {
		return err
	}
	var sectionRows proposalRows
	var colors []string
	for i, option := range options {
		for j, section := range option.Sections {
			encoded, err := json.Marshal(section.Colors)
			if err != nil {
				return fmt.Errorf("encode proposal colors: %w", err)
			}
			sectionRows.add(optionIDs[proposalSlot{proposalID, i}], j, section.Name, section.Description)
			colors = append(colors, string(encoded))
		}
	}
	if len(colors) == 0 {
		return nil
	}
	sectionIDs, err := insertProposalRows(ctx, tx,
		`INSERT INTO design_proposal_sections (option_id, position, name, description, colors)
		 SELECT * FROM unnest(CAST(? AS BIGINT[]), CAST(? AS INTEGER[]), CAST(? AS TEXT[]), CAST(? AS TEXT[]), CAST(? AS TEXT[])) RETURNING id, option_id, position`,
		sectionRows.parents, sectionRows.positions, sectionRows.names, sectionRows.descriptions, colors)
	if err != nil {
		return err
	}
	var itemRows proposalRows
	var photoIDs []int64
	var reactions []string
	var covers []bool
	for i, option := range options {
		for j, section := range option.Sections {
			for k, item := range section.Items {
				itemRows.add(sectionIDs[proposalSlot{optionIDs[proposalSlot{proposalID, i}], j}], k, item.Title, item.Spec)
				photoIDs = append(photoIDs, item.PhotoID)
				reactions = append(reactions, item.Reaction)
				covers = append(covers, item.Cover)
			}
		}
	}
	if len(photoIDs) == 0 {
		return nil
	}
	if err := checkProposalPhotos(ctx, tx, caseID, photoIDs); err != nil {
		return err
	}
	_, err = insertProposalRows(ctx, tx,
		`INSERT INTO design_proposal_items (section_id, position, title, spec, photo_id, reaction, cover, reaction_in_person)
		 SELECT given.*, given.reaction <> '' FROM unnest(CAST(? AS BIGINT[]), CAST(? AS INTEGER[]), CAST(? AS TEXT[]), CAST(? AS TEXT[]), CAST(? AS BIGINT[]), CAST(? AS TEXT[]), CAST(? AS BOOLEAN[])) given(section_id, position, title, spec, photo_id, reaction, cover) RETURNING id, section_id, position`,
		itemRows.parents, itemRows.positions, itemRows.names, itemRows.descriptions, photoIDs, reactions, covers)
	return err
}

type proposalSlot struct {
	parentID int64
	position int
}

func insertProposalRows(ctx context.Context, tx *Tx, query string, args ...any) (map[proposalSlot]int64, error) {
	ids := map[proposalSlot]int64{}
	err := eachRow(ctx, tx, "proposal content", query, args, func(row rowScanner) error {
		var id int64
		var slot proposalSlot
		if err := row.Scan(&id, &slot.parentID, &slot.position); err != nil {
			return err
		}
		ids[slot] = id
		return nil
	})
	return ids, err
}

func checkProposalPhotos(ctx context.Context, tx *Tx, caseID int64, photoIDs []int64) error {
	var allowed bool
	err := tx.QueryRowContext(ctx,
		`SELECT NOT EXISTS (SELECT 1 FROM unnest(CAST(? AS BIGINT[])) wanted(id) WHERE NOT EXISTS (
		   SELECT 1 FROM photos p WHERE p.id = wanted.id AND p.case_id = ? AND p.expense_id IS NULL AND p.transfer_milestone_id IS NULL AND NOT p.link_upload))`,
		photoIDs, caseID).Scan(&allowed)
	if err != nil {
		return fmt.Errorf("check proposal photos: %w", err)
	}
	if !allowed {
		return fmt.Errorf("%w: photo cannot be used in a proposal", ErrInvalid)
	}
	return nil
}

func (s *Store) UpdateProposal(ctx context.Context, id int64, input ProposalInput) (Proposal, error) {
	input, err := input.normalized()
	if err != nil {
		return Proposal{}, err
	}
	err = s.inTx(ctx, func(tx *Tx) error {
		state, err := lockProposal(ctx, tx, id)
		if err != nil {
			return err
		}
		if state.status != ProposalDraft {
			return fmt.Errorf("%w: a sent proposal cannot be edited", ErrWrongState)
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx, `UPDATE design_proposals SET title = ?, designer_note = ?, updated_at = ? WHERE id = ?`,
			input.Title, input.DesignerNote, now, id); err != nil {
			return fmt.Errorf("update proposal: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM design_proposal_options WHERE proposal_id = ?`, id); err != nil {
			return fmt.Errorf("replace proposal content: %w", err)
		}
		if err := insertProposalContent(ctx, tx, state.caseID, id, input.Options); err != nil {
			return err
		}
		return touchCase(ctx, tx, state.caseID, now)
	})
	if err != nil {
		return Proposal{}, err
	}
	return s.GetProposal(ctx, id)
}

func (s *Store) SendProposal(ctx context.Context, id int64) (Proposal, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		state, err := lockProposal(ctx, tx, id)
		if err != nil {
			return err
		}
		if state.status.answered() {
			return fmt.Errorf("%w: proposal is already answered", ErrWrongState)
		}
		now := s.timestamp()
		if state.status == ProposalDraft {
			if err := sendProposalDraft(ctx, tx, id, now); err != nil {
				return err
			}
		}
		if _, err := ensureShareLink(ctx, tx, state.caseID, ShareProposal, id, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, state.caseID, now)
	})
	if err != nil {
		return Proposal{}, err
	}
	return s.GetProposal(ctx, id)
}

func sendProposalDraft(ctx context.Context, tx *Tx, id int64, now string) error {
	if _, err := tx.ExecContext(ctx,
		`DELETE FROM design_proposal_sections s USING design_proposal_options o
		 WHERE o.id = s.option_id AND o.proposal_id = ? AND s.description = '' AND s.colors = '[]'
		   AND NOT EXISTS (SELECT 1 FROM design_proposal_items i WHERE i.section_id = s.id)`, id); err != nil {
		return fmt.Errorf("drop empty proposal sections: %w", err)
	}
	var empty bool
	err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM design_proposal_options o WHERE o.proposal_id = ?
		   AND NOT EXISTS (SELECT 1 FROM design_proposal_sections s WHERE s.option_id = o.id))`, id).Scan(&empty)
	if err != nil {
		return fmt.Errorf("check proposal content: %w", err)
	}
	if empty {
		return fmt.Errorf("%w: every proposal option needs content", ErrInvalid)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE design_proposals SET status = ?, sent_at = ?, updated_at = ? WHERE id = ?`, ProposalSent, now, now, id); err != nil {
		return fmt.Errorf("send proposal: %w", err)
	}
	return nil
}

func (s *Store) ReviseProposal(ctx context.Context, id int64) (Proposal, error) {
	var draftID int64
	err := s.inTx(ctx, func(tx *Tx) error {
		state, err := lockProposal(ctx, tx, id)
		if err != nil {
			return err
		}
		if state.latestStatus == ProposalDraft {
			draftID = state.latestID
			return nil
		}
		if state.latestID != id {
			return fmt.Errorf("%w: a newer proposal version exists", ErrWrongState)
		}
		proposals, err := queryProposals(ctx, tx, `p.id = ?`, id)
		if err != nil {
			return err
		}
		draftID, err = insertProposal(ctx, tx, state.caseID, state.groupID, state.nextVersion, proposals[0].asInput(), s.timestamp())
		return err
	})
	if err != nil {
		return Proposal{}, err
	}
	return s.GetProposal(ctx, draftID)
}

func (p Proposal) asInput() ProposalInput {
	input := ProposalInput{Title: p.Title, DesignerNote: p.DesignerNote, Options: make([]ProposalOptionInput, len(p.Options))}
	for i, option := range p.Options {
		sections := make([]ProposalSectionInput, len(option.Sections))
		for j, section := range option.Sections {
			items := make([]ProposalItemInput, len(section.Items))
			for k, item := range section.Items {
				items[k] = ProposalItemInput{PhotoID: item.PhotoID, Title: item.Title, Spec: item.Spec, Cover: item.Cover}
			}
			sections[j] = ProposalSectionInput{Name: section.Name, Description: section.Description, Colors: section.Colors, Items: items}
		}
		input.Options[i] = ProposalOptionInput{Name: option.Name, Description: option.Description, Sections: sections}
	}
	return input
}

func (s *Store) DeleteProposal(ctx context.Context, id int64) error {
	return s.inTx(ctx, func(tx *Tx) error {
		state, err := lockProposal(ctx, tx, id)
		if err != nil {
			return err
		}
		if state.status.answered() {
			return fmt.Errorf("%w: an answered proposal cannot be deleted", ErrWrongState)
		}
		if state.latestID != id {
			return fmt.Errorf("%w: a newer proposal version exists", ErrWrongState)
		}
		now := s.timestamp()
		if err := revokeShareLinks(ctx, tx, ShareProposal, id, now); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM design_proposals WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete proposal: %w", err)
		}
		return touchCase(ctx, tx, state.caseID, now)
	})
}

func (s *Store) RecordProposalReminder(ctx context.Context, id int64) (Proposal, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		state, err := lockProposal(ctx, tx, id)
		if err != nil {
			return err
		}
		if state.status != ProposalSent || state.superseded {
			return fmt.Errorf("%w: only an unanswered proposal can be reminded", ErrWrongState)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE design_proposals SET last_reminded_at = ?, remind_count = remind_count + 1 WHERE id = ?`, s.timestamp(), id); err != nil {
			return fmt.Errorf("record proposal reminder: %w", err)
		}
		return nil
	})
	if err != nil {
		return Proposal{}, err
	}
	return s.GetProposal(ctx, id)
}

type ProposalReactionInput struct {
	ItemID   int64  `json:"itemId"`
	Reaction string `json:"reaction"`
}

type ProposalReplyInput struct {
	Name       string                  `json:"name"`
	OptionID   int64                   `json:"optionId"`
	AsksChange bool                    `json:"asksChange"`
	Comment    string                  `json:"comment"`
	Reactions  []ProposalReactionInput `json:"reactions"`
}

const (
	ProposalLiked    = "like"
	ProposalDisliked = "dislike"
)

func (status ProposalStatus) answered() bool {
	return status == ProposalConfirmed || status == ProposalAsked
}

func (input ProposalReplyInput) checkedAnswer() error {
	switch {
	case !input.AsksChange:
		return nil
	case input.OptionID != 0:
		return fmt.Errorf("%w: pick a proposal option or ask for changes, not both", ErrInvalid)
	case input.Comment == "" && !slices.ContainsFunc(input.Reactions, func(mark ProposalReactionInput) bool { return mark.Reaction == ProposalDisliked }):
		return fmt.Errorf("%w: say what to change in the proposal", ErrInvalid)
	}
	return nil
}

func (s *Store) ReplyProposal(ctx context.Context, id int64, input ProposalReplyInput, by Requester) error {
	name, err := signerName(by.Name)
	if err != nil {
		return err
	}
	input.Comment = strings.TrimSpace(input.Comment)
	if tooLong(input.Comment, maxProposalTextRunes) {
		return fmt.Errorf("%w: proposal comment is too long", ErrInvalid)
	}
	if err := input.checkedAnswer(); err != nil {
		return err
	}
	return s.inTx(ctx, func(tx *Tx) error {
		state, err := lockProposal(ctx, tx, id)
		if err != nil {
			return err
		}
		if state.superseded {
			return fmt.Errorf("%w: a newer proposal version has been sent", ErrWrongState)
		}
		if state.status != ProposalSent {
			return fmt.Errorf("%w: proposal is already answered", ErrWrongState)
		}
		answer := `status = ?, confirmed_at = ?, confirmed_by = ?, confirmed_ip = ?, confirmed_user_agent = ?`
		status := ProposalConfirmed
		if input.AsksChange {
			answer, status = `status = ?, asked_at = ?, asked_by = ?, asked_ip = ?, asked_user_agent = ?`, ProposalAsked
		} else if err := chooseProposalOption(ctx, tx, id, input.OptionID); err != nil {
			return err
		}
		if err := saveProposalReactions(ctx, tx, id, input.Reactions); err != nil {
			return err
		}
		now := s.timestamp()
		if _, err := tx.ExecContext(ctx,
			`UPDATE design_proposals SET `+answer+`, client_comment = ? WHERE id = ?`, status, now, name, by.IP, by.UserAgent, input.Comment, id); err != nil {
			return fmt.Errorf("answer proposal: %w", err)
		}
		return touchCase(ctx, tx, state.caseID, now)
	})
}

func chooseProposalOption(ctx context.Context, tx *Tx, proposalID, optionID int64) error {
	var chosen int64
	err := tx.QueryRowContext(ctx,
		`UPDATE design_proposal_options SET chosen = TRUE WHERE proposal_id = ? AND id = ? RETURNING id`, proposalID, optionID).Scan(&chosen)
	if errors.Is(err, sql.ErrNoRows) {
		return fmt.Errorf("%w: choose one proposal option", ErrInvalid)
	}
	if err != nil {
		return fmt.Errorf("choose proposal option: %w", err)
	}
	return nil
}

func saveProposalReactions(ctx context.Context, tx *Tx, proposalID int64, reactions []ProposalReactionInput) error {
	marks := map[int64]string{}
	for _, reaction := range reactions {
		if reaction.Reaction != ProposalLiked && reaction.Reaction != ProposalDisliked {
			return fmt.Errorf("%w: unknown proposal reaction", ErrInvalid)
		}
		marks[reaction.ItemID] = reaction.Reaction
	}
	if len(marks) == 0 {
		return nil
	}
	itemIDs := make([]int64, 0, len(marks))
	values := make([]string, 0, len(marks))
	for id, reaction := range marks {
		itemIDs = append(itemIDs, id)
		values = append(values, reaction)
	}
	result, err := tx.ExecContext(ctx,
		`UPDATE design_proposal_items i SET reaction = marks.reaction, reaction_in_person = FALSE
		 FROM unnest(CAST(? AS BIGINT[]), CAST(? AS TEXT[])) marks(id, reaction), design_proposal_sections s, design_proposal_options o
		 WHERE i.id = marks.id AND s.id = i.section_id AND o.id = s.option_id AND o.proposal_id = ?`, itemIDs, values, proposalID)
	if err != nil {
		return fmt.Errorf("save proposal reactions: %w", err)
	}
	if affected, _ := result.RowsAffected(); int(affected) != len(marks) {
		return fmt.Errorf("%w: unknown proposal photo", ErrInvalid)
	}
	return nil
}
