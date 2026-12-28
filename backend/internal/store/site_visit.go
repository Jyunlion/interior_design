package store

import (
	"context"
	"database/sql"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	siteVisitCrewsWithinDays  = 3
	siteVisitPhotosSinceDays  = 30
	siteVisitSpotEveryDays    = 7
	siteVisitCeiling          = "ceiling"
	siteVisitSideHeight       = "height"
	siteVisitSideWidth        = "width"
	siteVisitQuestionMaxRunes = 200
)

type SiteVisit struct {
	CaseName string              `json:"caseName"`
	Archived bool                `json:"archived,omitempty"`
	Sample   bool                `json:"sample,omitempty"`
	Day      string              `json:"day"`
	Crews    []SiteVisitCrew     `json:"crews"`
	Photos   []SiteVisitPhotos   `json:"photos"`
	Spots    []SiteVisitSpot     `json:"spots"`
	Defects  []SiteVisitDefect   `json:"defects"`
	Issues   []SiteVisitQuestion `json:"issues"`
	Measures []SiteVisitMeasure  `json:"measures"`
	Items    []SiteVisitItem     `json:"items"`
	Todos    []SiteVisitTodo     `json:"todos"`

	PhotoIdeas []SiteVisitPhotoIdeas `json:"photoIdeas"`
	Progress   *SiteVisitProgress    `json:"progress,omitempty"`

	NewCase *SiteVisitNewCase `json:"newCase,omitempty"`
}

type SiteVisitNewCase struct {
	MeasuredSpaces int  `json:"measuredSpaces"`
	QuestionsLeft  int  `json:"questionsLeft"`
	Met            bool `json:"met"`
}

type SiteVisitCrew struct {
	ID        int64    `json:"id"`
	Trade     string   `json:"trade"`
	CrewName  string   `json:"crewName"`
	EntersOn  string   `json:"entersOn"`
	Standards []string `json:"standards"`
}

type SiteVisitCover struct {
	Trade    string `json:"trade"`
	EntersOn string `json:"entersOn"`
}

type SiteVisitPhotoItem struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	TakenToday bool   `json:"takenToday,omitempty"`
}

type SiteVisitPhotos struct {
	AssignmentID int64                `json:"assignmentId"`
	Trade        string               `json:"trade"`
	CoveredBy    *SiteVisitCover      `json:"coveredBy"`
	Items        []SiteVisitPhotoItem `json:"items"`
}

type SiteVisitSpot struct {
	ID          int64  `json:"id"`
	Name        string `json:"name"`
	LastTakenOn string `json:"lastTakenOn"`
	Due         bool   `json:"due"`
	NewTrade    string `json:"newTrade,omitempty"`
}

type SiteVisitDefect struct {
	ID          int64  `json:"id"`
	Location    string `json:"location"`
	Description string `json:"description"`
}

type SiteVisitQuestion struct {
	ID          int64  `json:"id"`
	Trade       string `json:"trade"`
	CrewName    string `json:"crewName"`
	Description string `json:"description"`
	Waiting     bool   `json:"waiting"`
	Answered    bool   `json:"answered,omitempty"`

	FixTrade string       `json:"fixTrade,omitempty"`
	FixState CrewFixState `json:"fixState,omitempty"`
}

type SiteVisitGap struct {
	Of   string `json:"of"`
	Side string `json:"side"`
}

type SiteVisitMeasure struct {
	Space string         `json:"space"`
	Gaps  []SiteVisitGap `json:"gaps"`
}

type SiteVisitItem struct {
	ID   int64               `json:"id"`
	Name string              `json:"name"`
	Gaps []ClientItemSizeGap `json:"gaps"`
}

type SiteVisitTodo struct {
	ID    int64  `json:"id"`
	Title string `json:"title"`
	DueOn string `json:"dueOn"`
	Done  bool   `json:"done"`
}

func (s *Store) SiteVisit(ctx context.Context, caseID int64) (SiteVisit, error) {
	today := s.today()
	visit := SiteVisit{Day: today}
	var schedule []CrewAssignment
	var takenToday map[int64]bool
	var ownLists []PhotoList
	var shots []looseShot
	var loggedToday bool
	var signed bool
	var newCase SiteVisitNewCase
	var measured, items = byCase[Measurement]{}, byCase[ClientItem]{}
	err := s.TogetherWithMain(ctx,
		func(ctx context.Context) error {
			err := s.db.QueryRowContext(ctx, `SELECT c.name, c.archived_at IS NOT NULL, c.is_sample,
				c.accepted_at IS NOT NULL OR EXISTS (SELECT 1 FROM quotes q WHERE q.case_id = c.id AND q.status = ?),
				GREATEST(`+firstMeetingAskedColumn+` - asked.settled, 0),
				c.first_meeting_done_at IS NOT NULL OR EXISTS (SELECT 1 FROM meeting_notes mn WHERE mn.case_id = c.id)
				FROM cases c LEFT JOIN LATERAL (`+firstMeetingAnswerCounts+`) asked ON true WHERE c.id = ?`, QuoteConfirmed, caseID).
				Scan(&visit.CaseName, &visit.Archived, &visit.Sample, &signed, &newCase.QuestionsLeft, &newCase.Met)
			return notFoundIfNoRows(err)
		},
		readInto(&schedule, func(ctx context.Context) ([]CrewAssignment, error) {
			return s.queryCrewAssignments(ctx, `a.case_id = ? AND c.accepted_at IS NULL`, caseID)
		}),
		readOf(&takenToday, caseID, s.photoItemsTakenToday),
		readOf(&shots, caseID, s.looseShots),
		readOf(&loggedToday, caseID, s.loggedPhotoToday),
		readInto(&ownLists, s.savedPhotoLists),
		readOf(&visit.Spots, caseID, s.siteVisitSpots),
		readOf(&visit.Defects, caseID, s.defectsToRecheck),
		readOf(&visit.Issues, caseID, s.siteVisitQuestions),
		readOf(&visit.Todos, caseID, s.siteVisitTodos),
		readInto(&measured, func(ctx context.Context) (byCase[Measurement], error) {
			return s.listMeasurements(ctx, oneCase(caseID))
		}),
		readInto(&items, func(ctx context.Context) (byCase[ClientItem], error) { return s.listClientItems(ctx, oneCase(caseID)) }),
	)
	if err != nil {
		return SiteVisit{}, err
	}
	visit.Crews = siteVisitCrews(schedule, today)
	visit.Photos = siteVisitPhotos(schedule, takenToday, today)
	var withoutLines []string
	if visit.PhotoIdeas, withoutLines = siteVisitPhotoIdeas(visit, schedule, ownLists, shots); len(withoutLines) > 0 {
		visit.Progress = &SiteVisitProgress{Trades: withoutLines, TakenToday: loggedToday}
	}
	visit.Spots = withSpotsDue(visit.Spots, schedule, today)
	visit.Measures = missingMeasures(measured.of(caseID))
	visit.Items = itemsToMeasure(items.of(caseID))
	if !signed && len(schedule) == 0 {
		newCase.MeasuredSpaces = len(measured.of(caseID))
		visit.NewCase = &newCase
	}
	return visit, nil
}

func (a CrewAssignment) offOn(day string) bool {
	return slices.ContainsFunc(a.OffDays, func(off domain.OffDay) bool { return off.Date == day })
}

func (a CrewAssignment) entersOn() string {
	day := a.StartsOn
	for day < a.EndsOn && a.offOn(day) {
		day = shiftDate(day, 1)
	}
	return day
}

func siteVisitCrews(schedule []CrewAssignment, today string) []SiteVisitCrew {
	crews := []SiteVisitCrew{}
	until := shiftDate(today, siteVisitCrewsWithinDays)
	for _, crew := range schedule {
		entersOn := crew.entersOn()
		if crew.DoneAt != nil || crew.EndsOn < today || entersOn > until || (entersOn <= today && crew.offOn(today)) {
			continue
		}
		standards := crew.Standards
		if standards == nil {
			standards = []string{}
		}
		crews = append(crews, SiteVisitCrew{ID: crew.ID, Trade: crew.Trade, CrewName: crew.CrewName, EntersOn: entersOn, Standards: standards})
	}
	return crews
}

func siteVisitPhotos(schedule []CrewAssignment, takenToday map[int64]bool, today string) []SiteVisitPhotos {
	photos := []SiteVisitPhotos{}
	for _, crew := range schedule {
		if crew.entersOn() > today {
			continue
		}
		items := []SiteVisitPhotoItem{}
		for _, item := range crew.PhotoItems {
			if item.missing() || takenToday[item.ID] {
				items = append(items, SiteVisitPhotoItem{ID: item.ID, Name: item.Name, TakenToday: takenToday[item.ID]})
			}
		}
		cover, alreadyCovered := coverOf(crew, schedule)
		if len(items) == 0 || alreadyCovered || (cover == nil && crew.EndsOn < shiftDate(today, -siteVisitPhotosSinceDays)) {
			continue
		}
		photos = append(photos, SiteVisitPhotos{AssignmentID: crew.ID, Trade: crew.Trade, CoveredBy: cover, Items: items})
	}
	return photos
}

func coverOf(concealed CrewAssignment, schedule []CrewAssignment) (next *SiteVisitCover, alreadyCovered bool) {
	for _, crew := range schedule {
		if crew.ID == concealed.ID || crew.StartsOn < concealed.StartsOn || !domain.CoversConcealedWork(crew.Trade, concealed.Trade) {
			continue
		}
		if crew.DoneAt != nil {
			alreadyCovered = true
			continue
		}
		if entersOn := crew.entersOn(); next == nil || entersOn < next.EntersOn {
			next = &SiteVisitCover{Trade: crew.Trade, EntersOn: entersOn}
		}
	}
	return next, alreadyCovered && next == nil
}

func withSpotsDue(spots []SiteVisitSpot, schedule []CrewAssignment, today string) []SiteVisitSpot {
	for i, spot := range spots {
		newTrade := latestTradeSince(schedule, spot.LastTakenOn, today)
		spots[i].NewTrade = newTrade
		spots[i].Due = spot.LastTakenOn < today && (newTrade != "" || spot.LastTakenOn <= shiftDate(today, -siteVisitSpotEveryDays))
	}
	return spots
}

func missingMeasures(measured []Measurement) []SiteVisitMeasure {
	measures := []SiteVisitMeasure{}
	notesCeilings := slices.ContainsFunc(measured, func(space Measurement) bool { return space.HeightCm > 0 })
	for _, space := range measured {
		gaps := []SiteVisitGap{}
		add := func(gap SiteVisitGap) {
			if !slices.Contains(gaps, gap) {
				gaps = append(gaps, gap)
			}
		}
		for _, opening := range space.Openings {
			if opening.WidthCm == 0 {
				add(SiteVisitGap{Of: opening.Kind, Side: siteVisitSideWidth})
			}
			if opening.HeightCm == 0 {
				add(SiteVisitGap{Of: opening.Kind, Side: siteVisitSideHeight})
			}
		}
		if notesCeilings && space.HeightCm == 0 {
			add(SiteVisitGap{Of: siteVisitCeiling, Side: siteVisitSideHeight})
		}
		if len(gaps) > 0 {
			measures = append(measures, SiteVisitMeasure{Space: space.Name, Gaps: gaps})
		}
	}
	return measures
}

func itemsToMeasure(items []ClientItem) []SiteVisitItem {
	toMeasure := []SiteVisitItem{}
	for _, item := range items {
		if item.Size.Plan != ClientItemKeep || !item.SizeMissing() {
			continue
		}
		toMeasure = append(toMeasure, SiteVisitItem{ID: item.ID, Name: item.Name, Gaps: item.Size.Gaps})
	}
	return toMeasure
}

func startOfDay(day string) string {
	at, err := time.ParseInLocation(time.DateOnly, day, domain.Taipei)
	if err != nil {
		return day
	}
	return formatTime(at)
}

func (s *Store) photoItemsTakenToday(ctx context.Context, caseID int64) (map[int64]bool, error) {
	taken := map[int64]bool{}
	err := eachRow(ctx, s.db, "photo items taken today",
		`SELECT DISTINCT crew_photo_item_id FROM photos WHERE case_id = ? AND crew_photo_item_id IS NOT NULL AND created_at >= ?`, []any{caseID, startOfDay(s.today())},
		func(row rowScanner) error {
			var id int64
			if err := row.Scan(&id); err != nil {
				return err
			}
			taken[id] = true
			return nil
		})
	return taken, err
}

func (s *Store) siteVisitSpots(ctx context.Context, caseID int64) ([]SiteVisitSpot, error) {
	spots := []SiteVisitSpot{}
	err := eachRow(ctx, s.db, "site visit photo spots",
		`SELECT s.id, s.name, COALESCE(MAX(p.spot_taken_on), '') FROM photo_spots s LEFT JOIN photos p ON p.photo_spot_id = s.id
		 WHERE s.case_id = ? GROUP BY s.id ORDER BY s.id`, []any{caseID},
		func(row rowScanner) error {
			var spot SiteVisitSpot
			if err := row.Scan(&spot.ID, &spot.Name, &spot.LastTakenOn); err != nil {
				return err
			}
			spots = append(spots, spot)
			return nil
		})
	return spots, err
}

func (s *Store) defectsToRecheck(ctx context.Context, caseID int64) ([]SiteVisitDefect, error) {
	defects := []SiteVisitDefect{}
	err := eachRow(ctx, s.db, "defects to recheck",
		`SELECT id, location, description FROM punch_items WHERE case_id = ? AND status = ? AND fix_reported_at IS NOT NULL ORDER BY id`, []any{caseID, PunchOpen},
		func(row rowScanner) error {
			var defect SiteVisitDefect
			if err := row.Scan(&defect.ID, &defect.Location, &defect.Description); err != nil {
				return err
			}
			defects = append(defects, defect)
			return nil
		})
	return defects, err
}

func (s *Store) siteVisitQuestions(ctx context.Context, caseID int64) ([]SiteVisitQuestion, error) {
	questions := []SiteVisitQuestion{}
	err := eachRow(ctx, s.db, "site visit questions",
		`SELECT i.id, a.trade, a.crew_name, LEFT(i.description, ?), i.waiting, i.status <> ?,
			CASE WHEN `+crewFixOpen+` THEN i.fix_trade ELSE '' END, CASE WHEN NOT `+crewFixOpen+` THEN '' WHEN i.fix_reported_at IS NOT NULL THEN '`+string(CrewFixReported)+`' WHEN i.fix_sent_at IS NOT NULL THEN '`+string(CrewFixWaiting)+`' ELSE '`+string(CrewFixUnsent)+`' END
		 FROM crew_issues i JOIN crew_assignments a ON a.id = i.crew_assignment_id
		 WHERE i.case_id = ? AND (i.status = ? OR (i.status = ? AND i.handled_at >= ?) OR (`+crewFixOpen+` AND i.fix_reported_at IS NOT NULL)) ORDER BY i.waiting DESC, i.id`,
		[]any{siteVisitQuestionMaxRunes, CrewIssueOpen, caseID, CrewIssueOpen, CrewIssueHandled, startOfDay(s.today())},
		func(row rowScanner) error {
			var question SiteVisitQuestion
			if err := row.Scan(&question.ID, &question.Trade, &question.CrewName, &question.Description, &question.Waiting, &question.Answered, &question.FixTrade, &question.FixState); err != nil {
				return err
			}
			questions = append(questions, question)
			return nil
		})
	return questions, err
}

func (s *Store) siteVisitTodos(ctx context.Context, caseID int64) ([]SiteVisitTodo, error) {
	todos := []SiteVisitTodo{}
	today := s.today()
	err := eachRow(ctx, s.db, "site visit todos",
		`SELECT id, title, due_on, done_at FROM case_todos WHERE case_id = ? AND NOT for_client AND ((done_at IS NULL AND due_on <= ?) OR done_at >= ?)
		 ORDER BY due_on = '', due_on, id`, []any{caseID, today, startOfDay(today)},
		func(row rowScanner) error {
			var todo SiteVisitTodo
			var doneAt sql.NullString
			if err := row.Scan(&todo.ID, &todo.Title, &todo.DueOn, &doneAt); err != nil {
				return err
			}
			todo.Done = doneAt.Valid
			todos = append(todos, todo)
			return nil
		})
	return todos, err
}
