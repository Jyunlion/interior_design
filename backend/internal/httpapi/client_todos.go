package httpapi

import (
	"context"
	"net/http"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type designerClientTodo struct {
	clientTodo
	TargetID    int64      `json:"targetId"`
	Since       *time.Time `json:"since,omitempty"`
	WaitingDays int        `json:"waitingDays"`
	OpenedAt    *time.Time `json:"openedAt,omitempty"`

	LastRemindedAt *time.Time `json:"lastRemindedAt,omitempty"`
	RemindCount    int        `json:"remindCount,omitempty"`
	ExtraDays      int        `json:"extraDays,omitempty"`
	FixedCount     int        `json:"fixedCount,omitempty"`
	Unsent         bool       `json:"unsent,omitempty"`
	Edited         bool       `json:"edited,omitempty"`
}

var todoShareKinds = map[clientTodoKind]store.ShareKind{
	todoQuote:       store.ShareQuote,
	todoChangeOrder: store.ShareChangeOrder,
	todoPayment:     store.SharePayment,
	todoDesignFee:   store.SharePayment,
	todoAdvance:     store.SharePayment,
	todoSelections:  store.ShareSelections,
	todoMeeting:     store.ShareMeeting,
	todoAcceptance:  store.ShareAcceptance,
	todoSettlement:  store.ShareSettlement,
	todoDrawing:     store.ShareDrawingApproval,
	todoHandover:    store.ShareHandover,
	todoProposal:    store.ShareProposal,

	todoDesignAgreement: store.ShareDesignAgreement,
	todoContract:        store.ShareConstructionContract,
	todoNeeds:           store.ShareNeeds,
	todoOutlets:         store.ShareOutlets,
	todoCabinets:        store.ShareCabinets,
	todoLights:          store.ShareLights,
	todoDoors:           store.ShareDoors,
	todoAircons:         store.ShareAircons,
}

type linkOpenKey struct {
	kind     store.ShareKind
	targetID int64
}

func (a *api) listClientTodos(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	todos, err := a.designerClientTodos(r.Context(), id)
	respond(w, http.StatusOK, todos, err)
}

func (a *api) designerClientTodos(ctx context.Context, caseID int64) ([]designerClientTodo, error) {
	c, err := a.store.GetCase(ctx, caseID)
	if err != nil {
		return nil, err
	}
	ctx = store.WithCaseReads(store.WithLoadedCase(ctx, c), caseID)
	var todos []clientTodo
	var opens []store.LinkOpen
	err = a.store.Together(ctx, readByID(&todos, caseID, a.caseClientTodos), readByID(&opens, caseID, a.store.ListLinkOpens))
	if err != nil {
		return nil, err
	}
	todos = waitingForClient(todos)
	lastOpened := map[linkOpenKey]time.Time{}
	for _, open := range opens {
		lastOpened[linkOpenKey{open.Kind, open.TargetID}] = open.LastOpenedAt
	}
	today := dateOnlyIn(a.store.Now())
	entries := make([]designerClientTodo, len(todos))
	for i, todo := range todos {
		entry := designerTodo(todo, today)
		if opened, ok := lastOpened[linkOpenKey{todoShareKinds[todo.Kind], todo.targetID}]; ok {
			entry.OpenedAt = &opened
		}
		if todo.Kind == todoItemSizes {
			entry.Token = a.store.ActiveShareToken(ctx, store.ShareProgress, caseID)
		}
		entries[i] = entry
	}
	return entries, nil
}

func designerTodo(todo clientTodo, today time.Time) designerClientTodo {
	entry := designerClientTodo{clientTodo: todo, TargetID: todo.targetID, Since: todo.since, LastRemindedAt: todo.remindedAt,
		RemindCount: todo.remindCount, ExtraDays: todo.extraDays, FixedCount: todo.fixedCount, Unsent: todo.unsent, Edited: todo.edited}
	if todo.since != nil {
		entry.WaitingDays = taipeiDaysBetween(*todo.since, today)
	}
	return entry
}

func dateOnlyIn(t time.Time) time.Time {
	local := t.In(taipei)
	return time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC)
}

func (a *api) countClientTodos(ctx context.Context, cases []store.CaseWithSummary) error {
	_, err := a.countTodosFromSources(ctx, cases)
	return err
}

func (a *api) countTodosFromSources(ctx context.Context, cases []store.CaseWithSummary) (map[int64]*clientTodoSources, error) {
	plain := make([]store.Case, len(cases))
	for i := range cases {
		plain[i] = cases[i].Case
	}
	sources, err := a.store.ClientTodoSourcesForCases(ctx, plain)
	if err != nil {
		return nil, err
	}
	today := a.todayInTaipei()
	for i := range cases {
		todos := waitingForClient(buildClientTodos(today, *sources[cases[i].ID]))
		noteUnsentShares(&cases[i].Summary, todos)
		if cases[i].AcceptedAt != nil {
			cases[i].Summary.ListsAsked, cases[i].Summary.ProposalsAsked = nil, nil
		}
		cases[i].Summary.DrawingsWaiting = countWaitingDrawings(todos)
		cases[i].Summary.ClientTodos, cases[i].Summary.OverdueClientTodos = countTodos(todos)
		reminds := countRemindsDue(withoutBlocked(todos, &cases[i].Summary), today)
		cases[i].Summary.ClientRemindsDue = reminds.total
		cases[i].Summary.ClientRemindsExpired = reminds.expired
		cases[i].Summary.DrawingRemindsDue = len(reminds.drawings)
		cases[i].Summary.DrawingRemindsDueIDs = reminds.drawings
		cases[i].Summary.SelectionRemindsDue = reminds.selections
		cases[i].Summary.OutletRemindsDue = reminds.outlets
		cases[i].Summary.CabinetRemindsDue = reminds.cabinets
		cases[i].Summary.LightRemindsDue = reminds.lights
		cases[i].Summary.DoorRemindsDue = reminds.doors
		cases[i].Summary.AirconRemindsDue = reminds.aircons
		cases[i].Summary.SelectionDecisions = sentDecisions(todos)
		cases[i].Summary.ClientItemsDue = countClientItemsDue(todos)
		cases[i].Summary.StillDesigning = stillDesigning(cases[i], *sources[cases[i].ID])
	}
	return sources, nil
}

func sentDecisions(todos []clientTodo) []store.OpenDecision {
	for _, todo := range todos {
		if todo.Kind == todoSelections && !todo.unsent {
			return slices.DeleteFunc(slices.Clone(todo.Decisions), func(decision store.OpenDecision) bool { return decision.By == "" })
		}
	}
	return nil
}

func noteUnsentShares(summary *store.CaseSummary, todos []clientTodo) {
	for _, todo := range todos {
		if todo.edited {
			summary.UnsentEdits++
			summary.OutletsEdited = summary.OutletsEdited || todo.Kind == todoOutlets
			summary.CabinetsEdited = summary.CabinetsEdited || todo.Kind == todoCabinets
			summary.LightsEdited = summary.LightsEdited || todo.Kind == todoLights
			summary.DoorsEdited = summary.DoorsEdited || todo.Kind == todoDoors
			summary.AirconsEdited = summary.AirconsEdited || todo.Kind == todoAircons
		}
		switch {
		case !todo.unsent && !todo.edited:
		case todo.Kind == todoDrawing:
			summary.UnsentDrawingIDs = append(summary.UnsentDrawingIDs, todo.targetID)
		case todo.Kind == todoSelections:
			summary.SelectionsUnsent = true
		case todo.Kind == todoOutlets:
			summary.OutletsUnsent = true
		case todo.Kind == todoCabinets:
			summary.CabinetsUnsent = true
		case todo.Kind == todoLights:
			summary.LightsUnsent = true
		case todo.Kind == todoDoors:
			summary.DoorsUnsent = true
		case todo.Kind == todoAircons:
			summary.AirconsUnsent = true
		default:
			summary.OtherUnsentShares++
		}
	}
}

func countWaitingDrawings(todos []clientTodo) int {
	waiting := 0
	for _, todo := range todos {
		if todo.Kind == todoDrawing && !todo.unsent {
			waiting++
		}
	}
	return waiting
}

func countTodos(todos []clientTodo) (total, overdue int) {
	for _, todo := range todos {
		if todo.unsent {
			continue
		}
		total++
		if todo.Overdue {
			overdue++
		}
	}
	return total, overdue
}

type unsignedQuote struct {
	store.QuoteVersion
	Total int64 `json:"total"`
}

type caseDetail struct {
	store.CaseWithSummary
	store.ConstructionScope
	Stage       *shareStage        `json:"stage"`
	BudgetQuote *store.BudgetQuote `json:"budgetQuote,omitempty"`
	DesignStage *designStage       `json:"designStage,omitempty"`

	UnsignedQuote *unsignedQuote `json:"unsignedQuote,omitempty"`
	ClientLimit   int64          `json:"clientLimit,omitempty"`

	NeverConfirmed []designerClientTodo `json:"neverConfirmed,omitempty"`
}

func (a *api) caseWithSummary(ctx context.Context, id int64) (caseDetail, error) {
	var assignments []store.CrewAssignment
	var latestQuote, budgetQuote *store.BudgetQuote
	readAssignments := func(ctx context.Context, _ []store.CaseWithSummary) (err error) {
		assignments, err = a.store.AssignmentsOfCases(ctx, []int64{id})
		return err
	}
	readBudgetQuote := func(ctx context.Context, cases []store.CaseWithSummary) (err error) {
		if len(cases) != 1 {
			return nil
		}
		latestQuote, err = a.store.LatestBudgetQuote(ctx, id)
		if cases[0].Budget > 0 {
			budgetQuote = latestQuote
		}
		return err
	}
	var scope store.ConstructionScope
	var facts store.DesignStageFacts
	readScope := func(ctx context.Context, _ []store.CaseWithSummary) (err error) {
		scope, facts, err = a.store.ConstructionScopeAndDesignStage(ctx, id)
		return err
	}
	sources := &clientTodoSources{}
	countTodos := func(ctx context.Context, cases []store.CaseWithSummary) error {
		found, err := a.countTodosFromSources(ctx, cases)
		if len(cases) == 1 && err == nil {
			sources = found[id]
		}
		return err
	}
	c, err := a.store.GetCaseWithSummary(ctx, id, countTodos, a.store.AddProfitDrops, readAssignments, readBudgetQuote, readScope)
	if err != nil {
		return caseDetail{}, err
	}
	today := a.store.Now().In(taipei)
	detail := caseDetail{CaseWithSummary: c, ConstructionScope: scope, BudgetQuote: budgetQuote, ClientLimit: facts.ClientLimit}
	for _, todo := range neverConfirmedTodos(today.Format(time.DateOnly), *sources) {
		detail.NeverConfirmed = append(detail.NeverConfirmed, designerTodo(todo, dateOnlyIn(today)))
	}
	if version := latestQuote.Unsigned(); version != nil && !sources.ConfirmedQuote() {
		detail.UnsignedQuote = &unsignedQuote{QuoteVersion: *version, Total: latestQuote.Total}
	}
	detail.Stage = progressStage(c.Case, assignments, scope, c.Summary.ConfirmedQuoteTotal > 0, today.Format(time.DateOnly))
	facts.Building = constructionBegan(detail.Stage)
	design := designStageOf(facts, *sources, c.Summary.DesignStepsDue, today.AddDate(0, 0, 1).Format(time.DateOnly))
	if c.AcceptedAt == nil && !sources.ConfirmedQuote() {
		detail.DesignStage = &design
	}
	detail.Stage = progressStageWithDesign(detail.Stage, c.StartOn, design.forClient())
	return detail, nil
}

func (a *api) setConstructionFinished(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ConstructionFinishedInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.SetConstructionFinished(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	detail, err := a.caseWithSummary(r.Context(), id)
	respond(w, http.StatusOK, detail, err)
}

func (a *api) setNoVisitNeeded(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.NoVisitNeededInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.SetNoVisitNeeded(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	detail, err := a.caseWithSummary(r.Context(), id)
	respond(w, http.StatusOK, detail, err)
}
