package httpapi

import (
	"cmp"
	"context"
	"net/http"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type moveInEarlier struct {
	Name string `json:"name"`
	By   string `json:"by"`
}

type moveInItem struct {
	Key         string              `json:"key"`
	Name        string              `json:"name"`
	Why         string              `json:"why,omitempty"`
	On          string              `json:"on,omitempty"`
	Arranged    bool                `json:"arranged,omitempty"`
	Unconfirmed bool                `json:"unconfirmed,omitempty"`
	ByFinish    bool                `json:"byFinish,omitempty"`
	After       *domain.MoveInAfter `json:"after,omitempty"`
	BookBy      string              `json:"bookBy,omitempty"`
	BookWhy     string              `json:"bookWhy,omitempty"`
	Was         string              `json:"was,omitempty"`
	Earlier     []moveInEarlier     `json:"earlier,omitempty"`

	Waiting    []string `json:"waiting,omitempty"`
	Hidden     bool     `json:"hidden,omitempty"`
	Fixed      bool     `json:"fixed,omitempty"`
	EstimateOn string   `json:"estimateOn,omitempty"`
	Own        bool     `json:"own,omitempty"`
}

type caseMoveIn struct {
	Shown         bool         `json:"shown"`
	Items         []moveInItem `json:"items"`
	ProgressToken string       `json:"progressToken"`
}

type moveInSources struct {
	Case        store.Case
	Schedule    []store.CrewAssignment
	Scope       store.ConstructionScope
	ClientItems []store.ClientItem
	Plan        store.MoveInPlan
	Today       string
}

func (sources moveInSources) facts() domain.MoveInFacts {
	calendar := caseWorkCalendar(sources.Case)
	facts := domain.MoveInFacts{Today: sources.Today, FinishOn: sources.Case.FinishOn, Calendar: calendar, ScopeKnown: sources.Scope.Signed, TradesLeft: sources.Scope.UnscheduledTrades, Fixed: sources.Plan.Fixed()}
	for _, visit := range sources.Schedule {
		if visit.CalledOffAt != nil {
			continue
		}
		done, declared := visit.DoneAt != nil, sources.Scope.DeclaredDone(visit)
		endsOn := calendar.CrewLeavesOn(visit.StartsOn, visit.EndsOn, visit.SundayWork)
		switch {
		case done:
			endsOn = taipeiDay(*visit.DoneAt)
		case declared:
			endsOn = min(endsOn, taipeiDay(*sources.Scope.FinishedAt))
		}
		facts.Visits = append(facts.Visits, domain.MoveInVisit{Trade: visit.Trade, StartsOn: calendar.CrewEntersOn(visit.StartsOn, visit.EndsOn, visit.SundayWork), EndsOn: endsOn,
			Confirmed: declared || (done && visit.DoneConfirmedAt != nil), OnHold: !done && !declared && !visit.HasWorkingDay()})
	}
	return facts
}

func moveInItems(sources moveInSources) []moveInItem {
	facts := sources.facts()
	steps := domain.MoveInSteps(facts)
	facts.Fixed = nil
	estimates := domain.MoveInSteps(facts)
	items := []moveInItem{}
	for i, step := range steps {
		edit := sources.Plan.Edits[step.Kind]
		item := moveInItem{Key: string(step.Kind), Name: step.Name, Why: step.Why, On: step.On, Arranged: step.Arranged, Unconfirmed: step.Unconfirmed, ByFinish: step.ByFinish, After: step.After,
			Waiting: step.Waiting, BookBy: step.BookBy, BookWhy: step.BookWhy, Hidden: edit.Hidden, Fixed: edit.On != "", EstimateOn: estimates[i].On}
		if step.Kind == domain.MoveInAppliances {
			item.Earlier = neededEarlier(sources.ClientItems, step.On)
		}
		items = append(items, item)
	}
	for _, own := range sources.Plan.Own {
		items = append(items, moveInItem{Key: own.Key, Name: own.Name, On: own.On, Fixed: own.On != "", Own: true})
	}
	for i := range items {
		items[i].Was = sources.Plan.ToldBefore(items[i].Key, items[i].On, sources.Today)
	}
	slices.SortStableFunc(items, func(a, b moveInItem) int { return cmp.Compare(cmp.Or(a.On, "9999"), cmp.Or(b.On, "9999")) })
	return items
}

var applianceNames = []string{"冰箱", "洗衣機", "烘衣機", "洗碗機", "烘碗機", "烤箱", "微波爐", "電器", "家電", "瓦斯爐", "感應爐", "電陶爐", "油煙機", "抽油煙機", "熱水器", "電視", "冷氣"}

func neededEarlier(items []store.ClientItem, on string) []moveInEarlier {
	earlier := []moveInEarlier{}
	for _, item := range items {
		waiting := item.Status != store.ClientItemDelivered && item.NeededBy != "" && (on == "" || item.NeededBy < on)
		if waiting && slices.ContainsFunc(applianceNames, func(name string) bool { return strings.Contains(item.Name, name) }) {
			earlier = append(earlier, moveInEarlier{Name: item.Name, By: item.NeededBy})
		}
	}
	return earlier
}

func moveInForClient(c store.Case, plan store.MoveInPlan, items []moveInItem) []moveInItem {
	if !plan.Shown || c.AcceptedAt != nil {
		return nil
	}
	shown := []moveInItem{}
	for _, item := range items {
		if item.Hidden {
			continue
		}
		item.Waiting, item.Fixed, item.EstimateOn, item.Own = nil, false, "", false
		shown = append(shown, item)
	}
	return shown
}

func moveInDays(items []moveInItem) map[string]string {
	days := map[string]string{}
	for _, item := range items {
		if !item.Hidden {
			days[item.Key] = item.On
		}
	}
	return days
}

func untoldMoveIn(c store.Case, plan store.MoveInPlan, items []moveInItem) *store.MoveInDays {
	return plan.UntoldDays(c.ID, moveInDays(moveInForClient(c, plan, items)))
}

func (a *api) registerMoveIn(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/move-in":                a.changeMoveIn(func(context.Context, *http.Request, int64) error { return nil }),
		"PUT /api/cases/{id}/move-in":                a.showMoveIn,
		"POST /api/cases/{id}/move-in/told":          a.changeMoveIn(a.tellMoveIn),
		"POST /api/cases/{id}/move-in/items":         a.addMoveInItem,
		"PUT /api/cases/{id}/move-in/items/{key}":    a.changeMoveInItem,
		"DELETE /api/cases/{id}/move-in/items/{key}": a.changeMoveIn(a.dropMoveInItem),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) caseMoveIn(ctx context.Context, caseID int64) (caseMoveIn, error) {
	sources := moveInSources{Today: a.todayInTaipei()}
	view := caseMoveIn{}
	err := a.store.Together(ctx,
		readByID(&sources.Case, caseID, a.store.GetCase),
		readInto(&sources.Schedule, func(ctx context.Context) ([]store.CrewAssignment, error) {
			return a.store.AssignmentsOfCases(ctx, []int64{caseID})
		}),
		func(ctx context.Context) (err error) {
			sources.Scope, _, err = a.store.ConstructionScopeAndDesignStage(ctx, caseID)
			return err
		},
		readByID(&sources.ClientItems, caseID, a.store.CaseClientItems),
		readByID(&sources.Plan, caseID, a.store.MoveInPlan),
		func(ctx context.Context) error {
			view.ProgressToken = a.store.ActiveShareToken(ctx, store.ShareProgress, caseID)
			return nil
		})
	view.Shown, view.Items = sources.Plan.Shown, moveInItems(sources)
	return view, err
}

func (a *api) changeMoveIn(change func(ctx context.Context, r *http.Request, caseID int64) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		if err := change(r.Context(), r, id); err != nil {
			writeStoreError(w, err)
			return
		}
		view, err := a.caseMoveIn(r.Context(), id)
		respond(w, http.StatusOK, view, err)
	}
}

func (a *api) tellMoveIn(ctx context.Context, _ *http.Request, caseID int64) error {
	view, err := a.caseMoveIn(ctx, caseID)
	if err != nil {
		return err
	}
	return a.store.RecordMoveInTold(ctx, caseID, moveInDays(view.Items))
}

func (a *api) dropMoveInItem(ctx context.Context, r *http.Request, caseID int64) error {
	return a.store.DropMoveInItem(ctx, caseID, r.PathValue("key"))
}

func (a *api) showMoveIn(w http.ResponseWriter, r *http.Request) {
	var input store.MoveInShownInput
	if decodeJSON(w, r, &input) {
		a.changeMoveIn(func(ctx context.Context, _ *http.Request, caseID int64) error {
			return a.store.SetMoveInShown(ctx, caseID, input)
		})(w, r)
	}
}

func (a *api) addMoveInItem(w http.ResponseWriter, r *http.Request) {
	var input store.MoveInItemInput
	if decodeJSON(w, r, &input) {
		a.changeMoveIn(func(ctx context.Context, _ *http.Request, caseID int64) error {
			return a.store.AddMoveInItem(ctx, caseID, input)
		})(w, r)
	}
}

func (a *api) changeMoveInItem(w http.ResponseWriter, r *http.Request) {
	var input store.MoveInItemInput
	if decodeJSON(w, r, &input) {
		a.changeMoveIn(func(ctx context.Context, r *http.Request, caseID int64) error {
			return a.store.ChangeMoveInItem(ctx, caseID, r.PathValue("key"), input)
		})(w, r)
	}
}
