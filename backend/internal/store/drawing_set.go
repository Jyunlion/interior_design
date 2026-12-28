package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type DrawingSheetInput struct {
	Kind    domain.DrawingSheetKind `json:"kind"`
	Skipped bool                    `json:"skipped"`
}

type DrawingPickInput struct {
	Kind    domain.DrawingSheetKind `json:"kind"`
	GroupID int64                   `json:"groupId"`
	Is      bool                    `json:"is"`
}

type DrawingReminderInput struct {
	Off bool `json:"off"`
}

type SheetCrewSight string

const (
	SheetOpenedByCrew SheetCrewSight = "opened"
	SheetSentToCrew   SheetCrewSight = "sent"
)

type SetDrawing struct {
	GroupID int64          `json:"groupId"`
	Title   string         `json:"title"`
	Crew    SheetCrewSight `json:"crew,omitempty"`
}

type SetSheet struct {
	Kind     domain.DrawingSheetKind `json:"kind"`
	Name     string                  `json:"name"`
	State    domain.SheetState       `json:"state"`
	Trades   []string                `json:"trades"`
	Need     *domain.SheetNeed       `json:"need"`
	Drawings []SetDrawing            `json:"drawings"`
	Listed   int                     `json:"listed,omitempty"`
}

type DrawingSet struct {
	Sheets    []SetSheet `json:"sheets"`
	HasTrades bool       `json:"hasTrades"`

	ReminderOff bool `json:"reminderOff"`
}

type drawingChoices struct {
	Skipped []domain.DrawingSheetKind            `json:"skipped,omitempty"`
	Picked  map[string][]domain.DrawingSheetKind `json:"picked,omitempty"`

	ReminderOff bool `json:"reminderOff,omitempty"`
}

type drawingSetSources struct {
	Choices  string         `json:"choices"`
	Quoted   []quotedLine   `json:"quoted"`
	Drawings []setDrawing   `json:"drawings"`
	Outlets  int            `json:"outlets"`
	Lights   int            `json:"lights"`
	Cabinets []CabinetKind  `json:"cabinets"`
	Selected []string       `json:"selected"`
	Visits   []sheetVisitOf `json:"visits"`
}

type quotedLine struct {
	Trade string `json:"trade"`
	Name  string `json:"name"`
}

type setDrawing struct {
	GroupID   int64     `json:"groupId"`
	Title     string    `json:"title"`
	Trades    string    `json:"trades"`
	CreatedAt time.Time `json:"createdAt"`
}

type sheetVisitOf struct {
	ID       int64        `json:"id"`
	Trade    string       `json:"trade"`
	StartsOn crewEntryDay `json:"startsOn"`
	EndsOn   string       `json:"endsOn"`
	Done     bool         `json:"done"`
	Sent     bool         `json:"sent"`
	OpenedAt *time.Time   `json:"openedAt"`
}

const listedLine = `NOT (listed.added_by_client AND listed.needs_review)`

var drawingSetFields = `'choices', cases.drawing_set,
	'quoted', (SELECT json_agg(json_build_object('trade', work.trade, 'name', work.name) ORDER BY work.first_line) FROM (
		SELECT li.trade, li.name, MIN(li.id) AS first_line FROM (
			(SELECT '` + string(ownerQuote) + `' AS kind, q.id FROM quotes q WHERE q.case_id = cases.id ORDER BY q.status = '` + string(QuoteConfirmed) + `' DESC, q.version DESC LIMIT 1)
			UNION ALL SELECT '` + string(ownerChangeOrder) + `', o.id FROM change_orders o WHERE o.case_id = cases.id AND o.status = '` + string(ChangeOrderApproved) + `'
		) agreed JOIN line_items li ON li.owner_kind = agreed.kind AND li.owner_id = agreed.id
		GROUP BY li.trade, li.name HAVING SUM(li.quantity_milli) > 0) work),
	'drawings', (SELECT json_agg(json_build_object('groupId', d.group_id, 'title', d.title, 'trades', d.trades, 'createdAt', d.created_at) ORDER BY d.title, d.group_id)
		FROM case_documents d WHERE d.case_id = cases.id AND d.category = '` + string(DocumentDrawing) + `'
			AND d.version = (SELECT MAX(newest.version) FROM case_documents newest WHERE newest.group_id = d.group_id)),
	'outlets', (SELECT COUNT(*) FROM case_outlets listed WHERE listed.case_id = cases.id AND ` + listedLine + `),
	'lights', (SELECT COUNT(*) FROM case_lights listed WHERE listed.case_id = cases.id AND ` + listedLine + `),
	'cabinets', (SELECT json_agg(listed.kind) FROM case_cabinets listed WHERE listed.case_id = cases.id AND ` + listedLine + `),
	'selected', (SELECT json_agg(DISTINCT s.location || ' ' || s.item || E'\n' || s.trade) FROM material_selections s WHERE s.case_id = cases.id AND s.trade <> '' AND s.status <> '` + string(SelectionRejected) + `')`

var drawingSetWithVisits = `json_build_object(` + drawingSetFields + `,
	'visits', (SELECT json_agg(json_build_object('id', a.id, 'trade', a.trade, 'startsOn', ` + crewEntryDayIn("cases", "a") + `, 'endsOn', a.ends_on, 'done', a.done_at IS NOT NULL,
			'sent', link.sent_at IS NOT NULL, 'openedAt', link.last_opened_at) ORDER BY a.starts_on, a.id)
		FROM ` + siteVisits + ` a LEFT JOIN LATERAL (SELECT MAX(l.sent_at) AS sent_at, MAX(l.last_opened_at) AS last_opened_at FROM share_links l
			WHERE l.kind = '` + string(ShareCrew) + `' AND l.target_id = a.id AND l.revoked_at IS NULL) link ON TRUE
		WHERE a.case_id = cases.id))`

func parseDrawingChoices(encoded string) (drawingChoices, error) {
	choices := drawingChoices{}
	if encoded != "" {
		if err := json.Unmarshal([]byte(encoded), &choices); err != nil {
			return choices, fmt.Errorf("decode the drawing choices: %w", err)
		}
	}
	return choices, nil
}

func (choices drawingChoices) picks() map[int64][]domain.DrawingSheetKind {
	picked := map[int64][]domain.DrawingSheetKind{}
	for group, kinds := range choices.Picked {
		if groupID, err := strconv.ParseInt(group, 10, 64); err == nil {
			picked[groupID] = kinds
		}
	}
	return picked
}

func (sources drawingSetSources) listed() map[domain.DrawingSheetKind]int {
	listed := map[domain.DrawingSheetKind]int{domain.SheetOutlets: sources.Outlets, domain.SheetLights: sources.Lights}
	for _, kind := range sources.Cabinets {
		switch kind {
		case CabinetCarpentry:
			listed[domain.SheetWoodwork]++
		case CabinetSystem:
			listed[domain.SheetCabinets]++
		case CabinetKitchen:
			listed[domain.SheetKitchen]++
		}
	}
	for _, selected := range sources.Selected {
		if place := splitLines(selected); domain.SameTrade(place[len(place)-1], paintTrade) {
			listed[domain.SheetPaint]++
		}
	}
	return listed
}

const paintTrade = "油漆"

func (sources drawingSetSources) facts() (domain.DrawingSetFacts, error) {
	choices, err := parseDrawingChoices(sources.Choices)
	facts := domain.DrawingSetFacts{Picked: choices.picks(), Skipped: choices.Skipped, Listed: sources.listed()}
	for _, line := range sources.Quoted {
		facts.Quoted = append(facts.Quoted, domain.QuotedWork(line))
	}
	for _, drawing := range sources.Drawings {
		facts.Drawings = append(facts.Drawings, drawing.forSet())
	}
	return facts, err
}

func (drawing setDrawing) forSet() domain.SheetDrawing {
	return domain.SheetDrawing{GroupID: drawing.GroupID, Title: drawing.Title, Trades: splitLines(drawing.Trades)}
}

func (drawing setDrawing) crewSight(visits []sheetVisitOf, trades []string) SheetCrewSight {
	sight := SheetCrewSight("")
	for _, visit := range visits {
		if !concernsTrade(splitLines(drawing.Trades), visit.Trade) || !slices.ContainsFunc(domain.SplitTrades(visit.Trade), func(part string) bool { return taggedForTrade(trades, part) }) {
			continue
		}
		if visit.OpenedAt != nil && visit.OpenedAt.After(drawing.CreatedAt) {
			return SheetOpenedByCrew
		}
		if visit.Sent || visit.OpenedAt != nil {
			sight = SheetSentToCrew
		}
	}
	return sight
}

func (sources drawingSetSources) set(today string) (DrawingSet, error) {
	facts, err := sources.facts()
	if err != nil {
		return DrawingSet{}, err
	}
	forgotten := shiftDate(today, -precedingTradeWithinDays)
	for _, visit := range sources.Visits {
		facts.Visits = append(facts.Visits, domain.SheetVisit{ID: visit.ID, Trade: visit.Trade, StartsOn: string(visit.StartsOn), Done: visit.Done || visit.EndsOn < forgotten})
	}
	choices, err := parseDrawingChoices(sources.Choices)
	if err != nil {
		return DrawingSet{}, err
	}
	set := DrawingSet{Sheets: []SetSheet{}, HasTrades: len(facts.Quoted)+len(facts.Visits) > 0, ReminderOff: choices.ReminderOff}
	for _, sheet := range domain.DrawingSet(facts) {
		shown := SetSheet{Kind: sheet.Kind, Name: sheet.Name, State: sheet.State, Trades: sheet.Trades, Need: sheet.Need, Drawings: []SetDrawing{}, Listed: sheet.Listed}
		for _, drawing := range sources.Drawings {
			if slices.Contains(sheet.Drawings, drawing.GroupID) {
				shown.Drawings = append(shown.Drawings, SetDrawing{GroupID: drawing.GroupID, Title: drawing.Title, Crew: drawing.crewSight(sources.Visits, sheet.Trades)})
			}
		}
		set.Sheets = append(set.Sheets, shown)
	}
	return set, nil
}

func (sources drawingSetSources) missingFor(visits []domain.SheetVisit) ([]domain.DrawingSheet, error) {
	choices, err := parseDrawingChoices(sources.Choices)
	if err != nil || choices.ReminderOff || len(visits) == 0 {
		return nil, err
	}
	facts, err := sources.facts()
	if err != nil {
		return nil, err
	}
	facts.Visits = visits
	return slices.DeleteFunc(domain.DrawingSet(facts), func(sheet domain.DrawingSheet) bool {
		return sheet.State != domain.SheetMissing || sheet.Need == nil
	}), nil
}

func (sources *drawingSetSources) missingBefore(crews []upcomingWorkCrew, today string) (map[int64][]string, error) {
	missing := map[int64][]string{}
	if sources == nil {
		return missing, nil
	}
	soon := shiftDate(today, CrewReadinessWithinDays)
	visits := []domain.SheetVisit{}
	for _, crew := range crews {
		if startsOn := string(crew.StartsOn); !crew.ReworkOpen && startsOn >= today && startsOn <= soon {
			visits = append(visits, domain.SheetVisit{ID: crew.ID, Trade: crew.Trade, StartsOn: startsOn})
		}
	}
	sheets, err := sources.missingFor(visits)
	for _, sheet := range sheets {
		missing[sheet.Need.AssignmentID] = append(missing[sheet.Need.AssignmentID], sheet.Name)
	}
	return missing, err
}

func missingSheetGaps(names []string) []ReadinessGap {
	if len(names) == 0 {
		return nil
	}
	return []ReadinessGap{{Kind: GapDrawingMissing, Names: names}}
}

func readDrawingSet(ctx context.Context, q scopeQueryer, caseID int64) (drawingSetSources, error) {
	var raw sql.NullString
	sources := drawingSetSources{}
	if err := q.QueryRowContext(ctx, `SELECT `+drawingSetWithVisits+` FROM cases WHERE cases.id = ?`, caseID).Scan(&raw); err != nil {
		return sources, notFoundIfNoRows(err)
	}
	if err := json.Unmarshal([]byte(raw.String), &sources); err != nil {
		return sources, fmt.Errorf("decode the drawing set: %w", err)
	}
	return sources, nil
}

func (s *Store) DrawingSet(ctx context.Context, caseID int64) (DrawingSet, error) {
	sources, err := readDrawingSet(ctx, s.db, caseID)
	if err != nil {
		return DrawingSet{}, err
	}
	return sources.set(s.today())
}

func knownSheet(kind domain.DrawingSheetKind) error {
	if !slices.Contains(domain.DrawingSheetKinds(), kind) {
		return fmt.Errorf("%w: unknown drawing sheet", ErrInvalid)
	}
	return nil
}

func (s *Store) changeDrawingSet(ctx context.Context, caseID int64, change func(drawingSetSources, *drawingChoices) error) (DrawingSet, error) {
	set := DrawingSet{}
	err := s.inTx(ctx, func(tx *Tx) error {
		var id int64
		if err := tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&id); err != nil {
			return notFoundIfNoRows(err)
		}
		sources, err := readDrawingSet(ctx, tx, caseID)
		if err != nil {
			return err
		}
		choices, err := parseDrawingChoices(sources.Choices)
		if err != nil {
			return err
		}
		if err := change(sources, &choices); err != nil {
			return err
		}
		saved, err := json.Marshal(choices)
		if err != nil {
			return fmt.Errorf("encode the drawing choices: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE cases SET drawing_set = ? WHERE id = ?`, string(saved), caseID); err != nil {
			return fmt.Errorf("save the drawing choices: %w", err)
		}
		sources.Choices = string(saved)
		set, err = sources.set(s.today())
		return err
	})
	return set, err
}

func withKind(kinds []domain.DrawingSheetKind, kind domain.DrawingSheetKind, wanted bool) []domain.DrawingSheetKind {
	others := slices.DeleteFunc(slices.Clone(kinds), func(known domain.DrawingSheetKind) bool { return known == kind })
	if wanted {
		return append(others, kind)
	}
	return append([]domain.DrawingSheetKind{}, others...)
}

func (s *Store) SkipDrawingSheet(ctx context.Context, caseID int64, input DrawingSheetInput) (DrawingSet, error) {
	if err := knownSheet(input.Kind); err != nil {
		return DrawingSet{}, err
	}
	return s.changeDrawingSet(ctx, caseID, func(_ drawingSetSources, choices *drawingChoices) error {
		choices.Skipped = withKind(choices.Skipped, input.Kind, input.Skipped)
		return nil
	})
}

func (s *Store) SetDrawingReminder(ctx context.Context, caseID int64, input DrawingReminderInput) (DrawingSet, error) {
	return s.changeDrawingSet(ctx, caseID, func(_ drawingSetSources, choices *drawingChoices) error {
		choices.ReminderOff = input.Off
		return nil
	})
}

func (s *Store) PickDrawingSheet(ctx context.Context, caseID int64, input DrawingPickInput) (DrawingSet, error) {
	if err := knownSheet(input.Kind); err != nil {
		return DrawingSet{}, err
	}
	return s.changeDrawingSet(ctx, caseID, func(sources drawingSetSources, choices *drawingChoices) error {
		index := slices.IndexFunc(sources.Drawings, func(drawing setDrawing) bool { return drawing.GroupID == input.GroupID })
		if index < 0 {
			return fmt.Errorf("%w: the drawing does not belong to this case", ErrInvalid)
		}
		facts := domain.DrawingSetFacts{Picked: choices.picks()}
		kept := map[string][]domain.DrawingSheetKind{}
		for _, drawing := range sources.Drawings {
			if kinds, decided := facts.Picked[drawing.GroupID]; decided {
				kept[strconv.FormatInt(drawing.GroupID, 10)] = kinds
			}
		}
		kept[strconv.FormatInt(input.GroupID, 10)] = withKind(facts.SheetsOf(sources.Drawings[index].forSet()), input.Kind, input.Is)
		choices.Picked = kept
		return nil
	})
}
