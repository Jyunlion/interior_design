package store

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"
)

type AgendaKind string

const (
	AgendaNeed            AgendaKind = "need"
	AgendaRequest         AgendaKind = "request"
	AgendaDesignAgreement AgendaKind = "design_agreement"
	AgendaPromise         AgendaKind = "promise"
	AgendaOwn             AgendaKind = "own"
	AgendaIntake          AgendaKind = "intake"
)

type AgendaOutcome string

const (
	AgendaUntouched AgendaOutcome = ""
	AgendaTalked    AgendaOutcome = "talked"
	AgendaLater     AgendaOutcome = "later"
)

const (
	maxAgendaKeyRunes      = 400
	maxAgendaTitleRunes    = 200
	maxAgendaDecisionRunes = 300
	maxOwnAgendaLines      = 50
	maxAgendaPromises      = 20
	agendaSizeNames        = 4
	agendaKeySeparator     = ":"
	agendaOwnPrefix        = string(AgendaOwn) + agendaKeySeparator
	agendaPromisePrefix    = string(AgendaPromise) + agendaKeySeparator
	agendaUrgentDays       = 7
	agendaLaterHeading     = "下次再談"
	meetingNoteSeparator   = "："
)

var openItemHeadings = []string{agendaLaterHeading, "待辦", "待辦事項", "待確認", "待討論"}

type AgendaLine struct {
	Key       string        `json:"key"`
	Kind      AgendaKind    `json:"kind"`
	ID        int64         `json:"id,omitempty"`
	Title     string        `json:"title"`
	Source    ShareKind     `json:"source,omitempty"`
	Gap       *ReadinessGap `json:"gap,omitempty"`
	Crew      *FinalCrew    `json:"crew"`
	DueOn     string        `json:"dueOn,omitempty"`
	ForClient bool          `json:"forClient"`

	Outcome  AgendaOutcome `json:"outcome"`
	Decision string        `json:"decision"`
	Deferred bool          `json:"deferred,omitempty"`
	LastNote string        `json:"lastNote,omitempty"`
	Talked   bool          `json:"talked,omitempty"`
	Closed   bool          `json:"closed,omitempty"`

	Options      []AgendaOption `json:"options,omitempty"`
	InPersonAt   *time.Time     `json:"inPersonAt,omitempty"`
	InPersonUndo bool           `json:"inPersonUndo,omitempty"`
	Token        string         `json:"token,omitempty"`

	Picked  bool `json:"picked"`
	Leaving bool `json:"leaving,omitempty"`

	rank     int64
	placedOn string
}

type AgendaEdit struct {
	Key       string        `json:"key"`
	Title     string        `json:"title"`
	Outcome   AgendaOutcome `json:"outcome"`
	Decision  string        `json:"decision"`
	Picked    bool          `json:"picked"`
	Dropped   bool          `json:"dropped"`
	SettledAt *time.Time    `json:"settledAt,omitempty"`

	id       int64
	caseID   int64
	rank     int64
	placedOn string
}

type AgendaAppointment struct {
	Title    string `json:"title"`
	StartsOn string `json:"startsOn"`
	StartsAt string `json:"startsAt"`
}

type LastMeeting struct {
	ID     int64  `json:"id"`
	HeldOn string `json:"heldOn"`
	Title  string `json:"title"`
	Body   string `json:"body"`
}

type MeetingAgenda struct {
	Lines       []AgendaLine       `json:"lines"`
	Next        *AgendaAppointment `json:"next"`
	LastMeeting *LastMeeting       `json:"lastMeeting"`

	FirstMeeting bool `json:"firstMeeting,omitempty"`

	Samples []BorrowedSample `json:"samples,omitempty"`

	clientName string
	edits      []AgendaEdit
}

type agendaSources struct {
	finalSources
	needs    []Need
	requests []ClientRequest
	meetings []MeetingNote
	edits    []AgendaEdit
	next     *AgendaAppointment
	intake   *ClientIntakeAnswers
	samples  []BorrowedSample
	asked    bool
	today    string
}

func (edit AgendaEdit) ownWords() bool {
	return strings.HasPrefix(edit.Key, agendaOwnPrefix) || strings.HasPrefix(edit.Key, agendaPromisePrefix)
}

func (s *Store) CaseMeetingAgenda(ctx context.Context, caseID int64) (MeetingAgenda, error) {
	sources := agendaSources{today: s.today()}
	var c Case
	err := s.TogetherWithMain(ctx,
		func(ctx context.Context) (err error) {
			c, err = s.GetCase(ctx, caseID)
			return err
		},
		func(ctx context.Context) error { return s.readBorrowedForCase(ctx, caseID, &sources.samples) })
	if err != nil {
		return MeetingAgenda{}, err
	}
	final, err := s.readFinalSources(ctx, c,
		func(ctx context.Context) error { return s.readOpenMusts(ctx, caseID, &sources.needs) },
		func(ctx context.Context) error { return s.readOpenRequests(ctx, caseID, &sources.requests) },
		func(ctx context.Context) error {
			byCase := map[int64]*ClientTodoSources{caseID: {}}
			err := s.batchMeetings(ctx, []int64{caseID}, byCase)
			sources.meetings = byCase[caseID].Meetings
			return err
		},
		func(ctx context.Context) error {
			edits, err := s.listAgendaEdits(ctx, oneCase(caseID))
			sources.edits = edits.of(caseID)
			return err
		},
		func(ctx context.Context) (err error) {
			sources.next, sources.intake, sources.asked, err = s.nextAppointmentAndIntake(ctx, caseID)
			return err
		})
	if err != nil {
		return MeetingAgenda{}, err
	}
	sources.finalSources = final
	if sources.selections, err = s.WithInPersonUndo(ctx, caseID, final.selections); err != nil {
		return MeetingAgenda{}, err
	}
	agenda := sources.agenda()
	agenda.clientName = c.ClientName
	agenda.Samples = sources.samples
	return agenda, nil
}

func (s *Store) readOpenMusts(ctx context.Context, caseID int64, needs *[]Need) error {
	return eachRow(ctx, s.db, "open must-have needs", `SELECT `+needList.columns+` FROM client_needs WHERE case_id = ? AND priority = ? AND `+needStatusNow+` = ? ORDER BY id`,
		[]any{caseID, NeedMust, NeedOpen}, func(row rowScanner) error {
			need, err := scanNeed(row)
			*needs = append(*needs, need)
			return err
		})
}

func (s *Store) readOpenRequests(ctx context.Context, caseID int64, requests *[]ClientRequest) error {
	return eachRow(ctx, s.db, "open client requests", `SELECT `+clientRequestColumns+` FROM client_requests WHERE case_id = ? AND status = ? ORDER BY id`,
		[]any{caseID, ClientRequestReceived}, func(row rowScanner) error {
			request, err := scanClientRequest(row)
			*requests = append(*requests, request)
			return err
		})
}

func (s *Store) nextAppointmentAndIntake(ctx context.Context, caseID int64) (*AgendaAppointment, *ClientIntakeAnswers, bool, error) {
	var next *AgendaAppointment
	var intake *ClientIntakeAnswers
	var rawNext, rawIntake []byte
	var asked bool
	err := s.db.QueryRowContext(ctx,
		`SELECT COALESCE((SELECT jsonb_build_object('title', ap.title, 'startsOn', ap.starts_on, 'startsAt', ap.starts_at)
		     FROM case_appointments ap WHERE ap.case_id = c.id AND ap.starts_on >= ? AND `+visitStillOn+` ORDER BY ap.starts_on, ap.starts_at, ap.id LIMIT 1), 'null'),
		   COALESCE((SELECT jsonb_build_object('budget', i.budget, 'budgetText', i.budget_text, 'houseType', i.house_type, 'spaces', i.spaces, 'finishBy', i.finish_by, 'lifestyle', i.lifestyle)
		     FROM client_intakes i WHERE i.case_id = c.id AND i.submitted_at IS NOT NULL ORDER BY i.id DESC LIMIT 1), 'null'),
		   c.first_meeting_done_at IS NOT NULL
		 FROM cases c WHERE c.id = ?`, s.today(), caseID).Scan(&rawNext, &rawIntake, &asked)
	if err != nil {
		return nil, nil, false, fmt.Errorf("load the next appointment and the intake: %w", notFoundIfNoRows(err))
	}
	for _, stored := range []struct {
		raw    []byte
		target any
	}{{rawNext, &next}, {rawIntake, &intake}} {
		if err := json.Unmarshal(stored.raw, stored.target); err != nil {
			return nil, nil, false, fmt.Errorf("decode the next appointment and the intake: %w", err)
		}
	}
	return next, intake, asked, nil
}

func (s *Store) listAgendaEdits(ctx context.Context, scope caseScope) (byCase[AgendaEdit], error) {
	where, args := scope.filter("case_id")
	edits := byCase[AgendaEdit]{}
	err := eachRow(ctx, s.db, "agenda edits", `SELECT id, case_id, line_key, title, outcome, decision, picked, dropped, rank, placed_on, settled_at FROM meeting_agenda_lines WHERE `+where+` ORDER BY id`, args,
		func(row rowScanner) error {
			var edit AgendaEdit
			var settledAt sql.NullString
			err := row.Scan(&edit.id, &edit.caseID, &edit.Key, &edit.Title, &edit.Outcome, &edit.Decision, &edit.Picked, &edit.Dropped, &edit.rank, &edit.placedOn, &settledAt)
			edit.SettledAt = parseTime(settledAt)
			edits.add(edit.caseID, edit)
			return err
		})
	return edits, err
}

func (sources agendaSources) agenda() MeetingAgenda {
	places := sources.materialPlaces()
	agenda := MeetingAgenda{Lines: []AgendaLine{}, Next: sources.next, FirstMeeting: !sources.metBefore(), edits: sources.edits}
	if len(sources.meetings) > 0 {
		last := sources.meetings[0]
		agenda.LastMeeting = &LastMeeting{ID: last.ID, HeldOn: last.HeldOn, Title: last.Title, Body: last.Body}
	}
	edits := map[string]AgendaEdit{}
	for _, edit := range sources.edits {
		edits[edit.Key] = edit
	}
	derived := map[string]bool{}
	urgent := sources.urgentUntil()
	for _, line := range sources.derivedLines() {
		if line.Kind == AgendaIntake && sources.metBefore() && !edits[line.Key].deferred() {
			continue
		}
		derived[line.Key] = true
		agenda.Lines = append(agenda.Lines, line.with(edits[line.Key], urgent).withMaterials(places))
	}
	for _, edit := range sources.edits {
		if derived[edit.Key] || !edit.shownWithoutSource() {
			continue
		}
		agenda.Lines = edit.line().with(edit, urgent).withMaterials(places).amongOpen(agenda.Lines)
	}
	agenda.Lines = append(agenda.Lines, sources.promises()...)
	slices.SortStableFunc(agenda.Lines, func(a, b AgendaLine) int { return cmp.Compare(a.rank, b.rank) })
	return agenda
}

func (line AgendaLine) amongOpen(lines []AgendaLine) []AgendaLine {
	if line.InPersonAt == nil || line.placedOn == "" {
		return append(lines, line)
	}
	i := slices.IndexFunc(lines, func(other AgendaLine) bool {
		return cmp.Or(cmp.Compare(line.neededOn(), other.neededOn()), line.compareListed(other)) < 0
	})
	if i < 0 {
		return append(lines, line)
	}
	return slices.Insert(lines, i, line)
}

func (line AgendaLine) compareListed(other AgendaLine) int {
	switch {
	case other.Kind == AgendaKind(FinalSizes) || other.Kind == AgendaNeed:
		return -1
	case other.Kind == line.Kind && len(line.Options) > 0 && len(other.Options) > 0:
		return cmp.Compare(line.Options[0].ID, other.Options[0].ID)
	}
	return 1
}

func (line AgendaLine) with(edit AgendaEdit, urgent string) AgendaLine {
	switch {
	case edit.SettledAt == nil:
		line.Outcome, line.Decision, line.rank = edit.Outcome, edit.Decision, edit.rank
		line.placedOn = edit.placedOn
	case edit.Outcome == AgendaTalked:
		line.Talked, line.LastNote = true, edit.Decision
	case edit.Outcome == AgendaLater:
		line.Deferred, line.LastNote = true, edit.Decision
	}
	line.Picked = edit.picks(line, urgent)
	line.Leaving = !line.Picked && edit.Dropped && edit.ownWords()
	return line
}

func (sources agendaSources) urgentUntil() string {
	meetsOn := sources.today
	if sources.next != nil {
		meetsOn = sources.next.StartsOn
	}
	day, err := time.Parse(time.DateOnly, meetsOn)
	if err != nil {
		return meetsOn
	}
	return day.AddDate(0, 0, agendaUrgentDays).Format(time.DateOnly)
}

func (edit AgendaEdit) picks(line AgendaLine, urgent string) bool {
	switch {
	case edit.written():
		return true
	case edit.Dropped:
		return false
	case edit.Picked:
		return true
	case edit.SettledAt == nil && (edit.Outcome != AgendaUntouched || edit.rank != 0):
		return true
	case line.Talked:
		return false
	case line.Kind == AgendaRequest || line.Kind == AgendaOwn || line.Kind == AgendaIntake || line.Deferred:
		return true
	}
	return line.DueOn != "" && line.DueOn <= urgent
}

func (edit AgendaEdit) written() bool {
	return edit.SettledAt == nil && edit.Decision != ""
}

func (edit AgendaEdit) shownWithoutSource() bool {
	if edit.ownWords() {
		return edit.SettledAt == nil || edit.Outcome == AgendaLater
	}
	return edit.written() || edit.SettledAt == nil && !edit.Dropped && edit.Outcome != AgendaUntouched
}

func (edit AgendaEdit) line() AgendaLine {
	prefix, _, _ := strings.Cut(edit.Key, agendaKeySeparator)
	kind := AgendaKind(prefix)
	if kind == AgendaKind(GapSelectionPrice) {
		kind = AgendaKind(FinalSelections)
	}
	return AgendaLine{Key: edit.Key, Kind: kind, Title: edit.Title, Closed: !edit.ownWords()}
}

func (sources agendaSources) derivedLines() []AgendaLine {
	lines := slices.Concat(sources.requestLines(), sources.intakeLines(), sources.documentLines(), sources.finalLines(), sources.needLines())
	for i := range lines {
		lines[i].Title = shortened(lines[i].Title, maxAgendaTitleRunes)
	}
	slices.SortStableFunc(lines, func(a, b AgendaLine) int { return cmp.Compare(a.neededOn(), b.neededOn()) })
	return lines
}

func (line AgendaLine) neededOn() string {
	if line.Closed && line.placedOn != "" {
		return line.placedOn
	}
	days := []string{crewReadinessNoLimit}
	if line.Crew != nil {
		days = append(days, line.Crew.StartsOn)
	}
	if line.DueOn != "" {
		days = append(days, line.DueOn)
	}
	return slices.Min(days)
}

func shortened(text string, limit int) string {
	runes := []rune(strings.Join(strings.Fields(text), " "))
	if len(runes) <= limit {
		return string(runes)
	}
	return string(runes[:limit-1]) + "…"
}

func agendaKey(kind string, id int64) string {
	return kind + agendaKeySeparator + strconv.FormatInt(id, 10)
}

func (sources agendaSources) requestLines() []AgendaLine {
	lines := []AgendaLine{}
	for _, request := range sources.requests {
		title := request.Description
		if request.Location != "" {
			title = request.Location + meetingNoteSeparator + title
		}
		lines = append(lines, AgendaLine{Key: agendaKey(string(AgendaRequest), request.ID), Kind: AgendaRequest, ID: request.ID, Title: title, Source: request.SourceKind, ForClient: true})
	}
	return lines
}

func (sources agendaSources) documentLines() []AgendaLine {
	lines := []AgendaLine{}
	for _, agreement := range sources.DesignAgreements {
		if agreement.Status == DesignAgreementSent {
			lines = append(lines, AgendaLine{Key: agendaKey(string(AgendaDesignAgreement), agreement.ID), Kind: AgendaDesignAgreement, ID: agreement.ID,
				Title: versionedTitle("設計委託單", int64(agreement.Version)), DueOn: agreement.ValidUntil, ForClient: true, Token: agreement.ShareToken})
		}
	}
	return lines
}

func (sources agendaSources) needLines() []AgendaLine {
	shared := sources.NeedsShare.SharedAt != nil && !sources.NeedsShare.Unsent
	lines := []AgendaLine{}
	for _, need := range sources.needs {
		lines = append(lines, AgendaLine{Key: agendaKey(string(AgendaNeed), need.ID), Kind: AgendaNeed, ID: need.ID, Title: need.Space + " " + need.Text, ForClient: need.AddedByClient || shared})
	}
	return lines
}

func (sources agendaSources) finalLines() []AgendaLine {
	decideBy := map[string]string{}
	for _, decision := range OpenDecisions(sources.selections) {
		decideBy[strings.TrimSpace(decision.Location+" "+decision.Item)] = decision.By
	}
	lines := []AgendaLine{}
	sizes := -1
	for _, thing := range sources.openThings() {
		line := thing.agendaLine()
		line.Crew = sources.firstCrew(thing)
		line.Token = sources.tokenOf(thing)
		if thing.gap.Kind == GapSelections {
			line.DueOn = decideBy[thing.gap.Names[0]]
		}
		if thing.kind != FinalSizes {
			lines = append(lines, line)
			continue
		}
		if sizes < 0 {
			sizes = len(lines)
			lines = append(lines, line)
			continue
		}
		joined := &lines[sizes]
		joined.Gap.Names = append(joined.Gap.Names, thing.gap.Names...)
		if line.neededOn() < joined.neededOn() {
			joined.Crew = line.Crew
		}
	}
	if sizes >= 0 {
		lines[sizes].Title += meetingNoteSeparator + namesInShort(lines[sizes].Gap.Names)
	}
	return lines
}

func namesInShort(names []string) string {
	if len(names) <= agendaSizeNames {
		return strings.Join(names, "、")
	}
	return fmt.Sprintf("%s等 %d 項", strings.Join(names[:agendaSizeNames], "、"), len(names))
}

func (thing openThing) agendaLine() AgendaLine {
	gap := thing.gap
	gap.Names = slices.Clone(gap.Names)
	line := AgendaLine{Key: string(thing.kind), Kind: AgendaKind(thing.kind), ID: gap.ID, Gap: &gap, ForClient: true}
	switch thing.kind {
	case FinalQuote, FinalProposal:
		line.Key, line.Title, line.ForClient = agendaKey(line.Key, gap.ID), gap.Names[0], gap.Sent
	case FinalChangeOrders:
		line.Key, line.Title, line.ForClient = agendaKey(line.Key, gap.ID), "變更單 "+gap.Names[0], gap.Sent
	case FinalDrawings:
		line.Key, line.Title, line.ForClient = agendaKey(line.Key, gap.ID), "圖面 "+gap.Names[0], gap.Sent
	case FinalSelections:
		line.Key, line.Title, line.ID = line.Key+agendaKeySeparator+gap.Names[0], gap.Names[0], 0
		if gap.Kind == GapSelectionPrice {
			line.Key, line.Title = string(GapSelectionPrice)+agendaKeySeparator+gap.Names[0], gap.Names[0]+"的價差"
		}
	case FinalNeeds:
		line.Title = "需求清單"
	case FinalOutlets:
		line.Title = "開關插座表"
	case FinalCabinets:
		line.Title = "櫃體表"
	case FinalLights:
		line.Title = "燈具表"
	case FinalDoors:
		line.Title = "室內門表"
	case FinalAircons:
		line.Title = "冷氣配置表"
	case FinalSizes:
		line.Title = "家電家具尺寸"
	}
	return line
}

func (sources agendaSources) promises() []AgendaLine {
	lines := []AgendaLine{}
	for _, note := range sources.meetings {
		open := openItemsOf(note.Body)
		if len(open) == 0 {
			continue
		}
		for _, item := range open[:min(len(open), maxAgendaPromises)] {
			title := shortened(item, maxAgendaTitleRunes)
			if !sources.knows(title, note.CreatedAt) {
				lines = append(lines, AgendaLine{Key: fmt.Sprintf("%s%d:%s", agendaPromisePrefix, note.ID, textFingerprint(foldedText(title))), Kind: AgendaPromise, Title: title, ForClient: note.Status != MeetingDraft})
			}
		}
		return lines
	}
	return lines
}

func (sources agendaSources) knows(title string, written time.Time) bool {
	folded := foldedText(title)
	return slices.ContainsFunc(sources.edits, func(edit AgendaEdit) bool {
		listed := foldedText(edit.Title)
		same := folded == listed || strings.HasPrefix(folded, listed+meetingNoteSeparator)
		return same && (edit.SettledAt == nil || !edit.SettledAt.Before(written))
	})
}

func openItemsOf(body string) []string {
	items := []string{}
	open := false
	for _, line := range strings.Split(body, "\n") {
		line = strings.TrimSpace(line)
		switch {
		case slices.Contains(openItemHeadings, strings.Trim(line, "：:【】[]■●# ")):
			open = true
		case line == "":
			open = open && len(items) == 0
		case open:
			if item := withoutMarker(line); item != "" && !slices.Contains(items, item) {
				items = append(items, item)
			}
		}
	}
	return items
}

func withoutMarker(line string) string {
	unnumbered := strings.TrimLeft(line, "0123456789")
	if unnumbered != line && strings.IndexAny(unnumbered, ".、)") == 0 {
		line = strings.TrimLeft(unnumbered, ".、)")
	}
	return strings.TrimSpace(strings.TrimLeft(line, "-*・•□☐ "))
}
