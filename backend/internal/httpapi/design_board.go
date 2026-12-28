package httpapi

import (
	"cmp"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const boardDeadlineSoonDays = 7

type boardGroup string

const (
	boardHoldsUp  boardGroup = "holds_up"
	boardDesigner boardGroup = "designer"
	boardClient   boardGroup = "client"
)

var boardGroupOrder = []boardGroup{boardHoldsUp, boardDesigner, boardClient}

type boardDeadlineKind string

const (
	boardDesignStep boardDeadlineKind = "design_step"
	boardDecide     boardDeadlineKind = "decide"
	boardOrder      boardDeadlineKind = "order"
	boardStart      boardDeadlineKind = "start"
)

type boardDeadline struct {
	Kind boardDeadlineKind `json:"kind"`
	On   string            `json:"on"`
	Name string            `json:"name,omitempty"`
}

type holdUpKind string

const (
	holdUpBuilding holdUpKind = "building"
	holdUpDesign   holdUpKind = "design"
	holdUpDecide   holdUpKind = "decide"
	holdUpOrder    holdUpKind = "order"
)

type boardHoldUp struct {
	Kind    holdUpKind `json:"kind"`
	StartOn string     `json:"startOn,omitempty"`
	ReadyOn string     `json:"readyOn,omitempty"`
	OrderBy string     `json:"orderBy,omitempty"`
	Name    string     `json:"name,omitempty"`
	Trade   string     `json:"trade,omitempty"`

	Scheduled bool `json:"scheduled,omitempty"`
}

type boardEntry struct {
	Case         store.CaseWithSummary `json:"case"`
	Group        boardGroup            `json:"group"`
	WaitingFor   leadWaiting           `json:"waitingFor"`
	Days         int                   `json:"days"`
	Idle         bool                  `json:"idle,omitempty"`
	Signed       bool                  `json:"signed,omitempty"`
	Lead         *lead                 `json:"lead,omitempty"`
	Stage        *designStage          `json:"stage,omitempty"`
	Waiting      *designerClientTodo   `json:"waiting,omitempty"`
	WaitingCount int                   `json:"waitingCount,omitempty"`
	Unsent       *designerClientTodo   `json:"unsent,omitempty"`
	LeftOpen     []openListBrief       `json:"leftOpen,omitempty"`
	StartOn      string                `json:"startOn,omitempty"`
	Deadline     *boardDeadline        `json:"deadline,omitempty"`
	HoldUp       *boardHoldUp          `json:"holdUp,omitempty"`
}

type designBoard struct {
	Cases []boardEntry `json:"cases"`
}

var designTodoKinds = map[clientTodoKind]bool{
	todoNeeds: true, todoOutlets: true, todoCabinets: true, todoLights: true, todoDoors: true, todoAircons: true,
	todoSelections: true, todoProposal: true, todoDrawing: true, todoItemSizes: true,
}

var signingTodoKinds = map[clientTodoKind]bool{todoQuote: true, todoDesignAgreement: true, todoContract: true, todoMeeting: true}

func (a *api) registerDesignBoard(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/design-board", a.requireDesigner(a.getDesignBoard))
}

func (a *api) getDesignBoard(w http.ResponseWriter, r *http.Request) {
	cases, err := a.store.DesignBoard(r.Context(), a.countTodosFromSources)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	board, err := designBoardOf(cases, dateOnlyIn(a.store.Now()))
	respond(w, http.StatusOK, board, err)
}

func designBoardOf(cases []store.DesignBoardCase, today time.Time) (designBoard, error) {
	board := designBoard{Cases: []boardEntry{}}
	for _, c := range cases {
		entry, listed, err := boardEntryOf(c, today)
		if err != nil {
			return board, err
		}
		if listed {
			board.Cases = append(board.Cases, entry)
		}
	}
	soon := today.AddDate(0, 0, boardDeadlineSoonDays).Format(time.DateOnly)
	slices.SortStableFunc(board.Cases, func(a, b boardEntry) int {
		return cmp.Or(
			cmp.Compare(slices.Index(boardGroupOrder, a.Group), slices.Index(boardGroupOrder, b.Group)),
			cmp.Compare(a.heldUpOn(), b.heldUpOn()),
			compareDays(a.pressingDay(soon), b.pressingDay(soon)),
			cmp.Compare(b.Days, a.Days),
		)
	})
	return board, nil
}

func boardEntryOf(c store.DesignBoardCase, day time.Time) (boardEntry, bool, error) {
	today := day.Format(time.DateOnly)
	entry := boardEntry{Case: c.CaseWithSummary, Signed: c.Sources.ConfirmedQuote(), WaitingFor: leadWaitsForDesigner, LeftOpen: listsLeftOpen(c.Sources)}
	waiting, unsent := designTodos(buildClientTodos(today, c.Sources), entry.Signed)
	if unsent != nil {
		first := designerTodo(*unsent, day)
		entry.Unsent = &first
	}
	designerHasWork := unsent != nil || len(entry.LeftOpen) > 0 || designerHasDesignWork(c.Summary)
	unsignedCase := !entry.Signed && c.Lead != nil
	if unsignedCase {
		found := caseLead(*c.Lead, day)
		if found.dismissed {
			return entry, false, nil
		}
		facts := c.Lead.DesignStage
		facts.Building = c.CrewCame
		stage := designStageOf(facts, c.Sources, c.Summary.DesignStepsDue, day.AddDate(0, 0, 1).Format(time.DateOnly))
		entry.Lead, entry.Stage, entry.WaitingFor = &found, &stage, found.WaitingFor
	} else if !designerHasWork && !signedDesignLeft(c, waiting) {
		return entry, false, nil
	} else if len(waiting) > 0 && !designerHasWork {
		entry.WaitingFor = leadWaitsForClient
	}
	if entry.Lead == nil && clientReplied(c.Summary) {
		entry.WaitingFor = leadWaitsForDesigner
	}
	entry.countDays(c, waiting, day)
	entry.StartOn = startOf(c, today)
	entry.Deadline = nextDeadline(c, entry.StartOn, today)
	holdUp, err := entry.holdUpOf(c, today)
	if err != nil {
		return entry, false, err
	}
	entry.HoldUp = holdUp
	switch {
	case holdUp != nil:
		entry.Group = boardHoldsUp
	case entry.WaitingFor == leadWaitsForClient:
		entry.Group = boardClient
	default:
		entry.Group = boardDesigner
	}
	return entry, true, nil
}

func designTodos(todos []clientTodo, signed bool) (waiting []clientTodo, unsent *clientTodo) {
	for _, todo := range waitingForClient(todos) {
		switch {
		case !designTodoKinds[todo.Kind] && (signed || !signingTodoKinds[todo.Kind]):
		case todo.unsent || todo.edited:
			if unsent == nil {
				unsent = &todo
			}
		case todo.since != nil && (!expiringKinds[todo.Kind] || !todo.Overdue):
			waiting = append(waiting, todo)
		}
	}
	slices.SortStableFunc(waiting, func(a, b clientTodo) int { return a.since.Compare(*b.since) })
	return waiting, unsent
}

func signedDesignLeft(c store.DesignBoardCase, waiting []clientTodo) bool {
	return len(waiting) > 0 || len(c.OpenSteps()) > 0 || len(c.Summary.OrdersLeft) > 0 || c.Summary.PendingSelections > 0
}

func clientReplied(summary store.CaseSummary) bool {
	return len(summary.ListsAsked)+len(summary.ProposalsAsked)+summary.OpenClientRequests+summary.AppointmentRequests+summary.SelectionsToRedo+
		summary.NeedsToReview+summary.OutletsToReview+summary.CabinetsToReview+summary.LightsToReview+summary.DoorsToReview+summary.AirconsToReview+summary.SizesToReview > 0
}

func designerHasDesignWork(summary store.CaseSummary) bool {
	return clientReplied(summary) || summary.SelectionsToPrice+len(summary.DesignStepsDue)+len(summary.SelectionsToOrder) > 0
}

func (entry *boardEntry) countDays(c store.DesignBoardCase, waiting []clientTodo, day time.Time) {
	if entry.WaitingFor == leadWaitsForClient {
		if len(waiting) > 0 {
			first := designerTodo(waiting[0], day)
			if first.Kind == todoItemSizes {
				first.Token = c.ProgressToken
			}
			entry.Waiting, entry.WaitingCount, entry.Days = &first, len(waiting), first.WaitingDays
			return
		}
		if c.Lead != nil && c.Lead.Estimate != nil {
			entry.Days = max(taipeiDaysBetween(c.Lead.Estimate.GivenAt, day), 0)
			return
		}
	}
	if since, replied := repliedSince(c.Summary.WaitingSince); replied && entry.WaitingFor == leadWaitsForDesigner {
		entry.Days = max(taipeiDaysBetween(since, day), 0)
		return
	}
	entry.Idle = true
	if entry.Lead != nil {
		entry.Days = entry.Lead.IdleDays
		return
	}
	entry.Days = idleDays(c.UpdatedAt, "", day)
}

func repliedSince(waitingSince map[string]string) (time.Time, bool) {
	var oldest time.Time
	for _, key := range []string{"clientReplies", "selectionsToRedo"} {
		since, err := time.Parse(time.RFC3339, waitingSince[key])
		if err == nil && (oldest.IsZero() || since.Before(oldest)) {
			oldest = since
		}
	}
	return oldest, !oldest.IsZero()
}

func startOf(c store.DesignBoardCase, today string) string {
	stage := progressStage(c.Case, c.Visits, store.ConstructionScope{}, false, today)
	if stage == nil || stage.Phase != stageNotStarted {
		return c.StartOn
	}
	days := slices.DeleteFunc([]string{stage.StartsOn, stage.FirstEntryOn}, func(day string) bool { return day == "" })
	if len(days) == 0 {
		return c.StartOn
	}
	return slices.Min(days)
}

func nextDeadline(c store.DesignBoardCase, startOn, today string) *boardDeadline {
	deadlines := []boardDeadline{}
	if steps := c.OpenSteps(); len(steps) > 0 {
		deadlines = append(deadlines, boardDeadline{Kind: boardDesignStep, On: steps[0].DueOn, Name: steps[0].Name})
	}
	if decisions := store.OpenDecisions(c.Sources.Selections); len(decisions) > 0 {
		deadlines = append(deadlines, boardDeadline{Kind: boardDecide, On: decisions[0].By, Name: placeName(decisions[0].Location, decisions[0].Item)})
	}
	if orders := c.Summary.OrdersLeft; len(orders) > 0 {
		deadlines = append(deadlines, boardDeadline{Kind: boardOrder, On: orders[0].OrderBy, Name: orders[0].Name})
	}
	if startOn >= today {
		deadlines = append(deadlines, boardDeadline{Kind: boardStart, On: startOn})
	}
	deadlines = slices.DeleteFunc(deadlines, func(deadline boardDeadline) bool { return deadline.On == "" })
	if len(deadlines) == 0 {
		return nil
	}
	next := slices.MinFunc(deadlines, func(a, b boardDeadline) int { return cmp.Compare(a.On, b.On) })
	return &next
}

func placeName(location, item string) string {
	return strings.TrimSpace(location + " " + item)
}

func (entry boardEntry) holdUpOf(c store.DesignBoardCase, today string) (*boardHoldUp, error) {
	if entry.Stage != nil && entry.Stage.Building {
		return &boardHoldUp{Kind: holdUpBuilding}, nil
	}
	if entry.StartOn != "" && (entry.Stage != nil || hasUnfinishedStep(c)) {
		readyOn, err := c.DesignReadyOn(today, entry.reached())
		if err != nil {
			return nil, err
		}
		if readyOn >= entry.StartOn {
			return &boardHoldUp{Kind: holdUpDesign, StartOn: entry.StartOn, ReadyOn: readyOn, Scheduled: len(c.Steps) > 0}, nil
		}
	}
	return lateMaterial(c, today), nil
}

func hasUnfinishedStep(c store.DesignBoardCase) bool {
	return slices.ContainsFunc(c.OpenSteps(), func(step store.DesignStep) bool { return !step.Finished })
}

func (entry boardEntry) reached() domain.DesignStepKind {
	if entry.Stage == nil {
		return domain.DesignStepQuote
	}
	state := func(key store.DesignStageStep) stageStepState { return entry.Stage.step(key).State }
	switch {
	case state(store.StageQuote) == stepDone:
		return domain.DesignStepQuote
	case state(store.StageQuote) == stepDraft || state(store.StageChoices) == stepDone:
		return domain.DesignStepDrawings
	case slices.Contains([]stageStepState{stepDone, stepPassed, stepSkipped}, state(store.StageProposal)):
		return domain.DesignStepRevision
	case entry.Stage.step(store.StageProposal).reached():
		return domain.DesignStepProposal
	}
	return domain.DesignStepMeasure
}

func lateMaterial(c store.DesignBoardCase, today string) *boardHoldUp {
	late := []boardHoldUp{}
	for _, order := range c.Summary.OrdersLeft {
		if order.Placement == "" && domain.OrderPassed(order.OrderBy, today) {
			late = append(late, boardHoldUp{Kind: holdUpOrder, StartOn: order.CrewStartsOn, OrderBy: order.OrderBy, Name: order.Name, Trade: order.Trade})
		}
	}
	for _, selection := range c.Sources.Selections {
		decision := selection.Decision
		if decision == nil || decision.CrewSupplied || decision.Placement != "" {
			continue
		}
		if orderBy := domain.LatestOrderDayOfDecision(decision.RuleDay); domain.OrderPassed(orderBy, today) {
			late = append(late, boardHoldUp{Kind: holdUpDecide, StartOn: decision.CrewStartsOn, OrderBy: orderBy, Name: placeName(selection.Location, selection.Item), Trade: decision.Trade})
		}
	}
	if len(late) == 0 {
		return nil
	}
	first := slices.MinFunc(late, func(a, b boardHoldUp) int {
		return cmp.Or(cmp.Compare(a.StartOn, b.StartOn), cmp.Compare(a.OrderBy, b.OrderBy))
	})
	return &first
}

func (entry boardEntry) heldUpOn() string {
	if entry.HoldUp == nil {
		return ""
	}
	return entry.HoldUp.StartOn
}

func (entry boardEntry) pressingDay(soon string) string {
	if entry.HoldUp != nil || entry.Deadline == nil || entry.Deadline.On > soon {
		return ""
	}
	return entry.Deadline.On
}

func compareDays(a, b string) int {
	if a == b {
		return 0
	}
	if a == "" || b == "" {
		return cmp.Compare(b, a)
	}
	return cmp.Compare(a, b)
}
