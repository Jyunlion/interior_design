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

type arrangementLeftOut string

const (
	leftOutScheduled arrangementLeftOut = "scheduled"
	leftOutUnlisted  arrangementLeftOut = "unlisted"
	leftOutDeposit   arrangementLeftOut = "deposit"
)

type moveInArrangement struct {
	Key         string   `json:"key"`
	Name        string   `json:"name"`
	Why         string   `json:"why,omitempty"`
	By          string   `json:"by"`
	DoneOn      string   `json:"doneOn,omitempty"`
	DoneFor     string   `json:"doneFor,omitempty"`
	ClientItems []string `json:"clientItems,omitempty"`

	Hidden     bool               `json:"hidden,omitempty"`
	LeftOut    arrangementLeftOut `json:"leftOut,omitempty"`
	Own        bool               `json:"own,omitempty"`
	DaysBefore *int               `json:"daysBefore,omitempty"`
	Suggested  int                `json:"suggested,omitempty"`
}

func movingDay(items []moveInItem) string {
	for _, item := range items {
		if item.Key == string(domain.MoveInMoving) && !item.Hidden {
			return item.On
		}
	}
	return ""
}

func stepOf(items []moveInItem, kind domain.MoveInKind) *moveInItem {
	index := slices.IndexFunc(items, func(item moveInItem) bool { return kind != "" && item.Key == string(kind) })
	if index < 0 {
		return nil
	}
	return &items[index]
}

func whyLeftOut(rule domain.ArrangementRule, step *moveInItem, depositTracked bool) arrangementLeftOut {
	switch {
	case rule.Kind == domain.ArrangeDeposit && depositTracked:
		return leftOutDeposit
	case step == nil:
		return ""
	case step.Hidden:
		return leftOutUnlisted
	case step.Arranged && rule.Step != domain.MoveInMoving:
		return leftOutScheduled
	}
	return ""
}

func moveInArrangements(sources moveInSources, items []moveInItem) []moveInArrangement {
	arrangements := []moveInArrangement{}
	movingOn := movingDay(items)
	if movingOn == "" {
		return arrangements
	}
	arranging := sources.Plan.Arranging
	for _, rule := range domain.ArrangementRules() {
		step := stepOf(items, rule.Step)
		edit, chosen := arranging.Edits[rule.Kind]
		arrangement := moveInArrangement{Key: string(rule.Kind), Name: rule.Name, Why: rule.Why, DaysBefore: edit.DaysBefore, Suggested: rule.DaysAhead, LeftOut: whyLeftOut(rule, step, sources.Plan.DepositTracked)}
		arrangement.Hidden = edit.Hidden || (!chosen && arrangement.LeftOut != "")
		switch {
		case edit.DaysBefore != nil:
			arrangement.By = domain.ArrangeBy(movingOn, *edit.DaysBefore, "")
		case step != nil:
			arrangement.By = domain.ArrangeBy(movingOn, rule.DaysAhead, step.BookBy)
		default:
			arrangement.By = domain.ArrangeBy(movingOn, rule.DaysAhead, "")
		}
		if rule.Kind == domain.ArrangeAppliances {
			arrangement.ClientItems = appliancesListed(sources.ClientItems)
		}
		arrangement.markDone(arranging.Done, movingOn, rule.AnyDay)
		arrangements = append(arrangements, arrangement)
	}
	for _, own := range arranging.Own {
		arrangement := moveInArrangement{Key: own.Key, Name: own.Name, By: domain.ArrangeBy(movingOn, own.DaysBefore, ""), DaysBefore: &own.DaysBefore, Own: true}
		arrangement.markDone(arranging.Done, movingOn, false)
		arrangements = append(arrangements, arrangement)
	}
	slices.SortStableFunc(arrangements, func(a, b moveInArrangement) int { return cmp.Compare(a.By, b.By) })
	return arrangements
}

func (arrangement *moveInArrangement) markDone(done map[string]store.DoneArrangement, movingOn string, anyDay bool) {
	mark, ok := done[arrangement.Key]
	if !ok {
		return
	}
	arrangement.DoneOn = mark.On
	if mark.MovingOn != movingOn && !anyDay {
		arrangement.DoneFor = mark.MovingOn
	}
}

func sayTheSameBookingDays(items []moveInItem, arrangements []moveInArrangement) {
	for _, arrangement := range arrangements {
		rule, _ := domain.ArrangementRuleOf(domain.ArrangementKind(arrangement.Key))
		step := stepOf(items, rule.Step)
		switch {
		case step == nil || step.BookBy == "" || arrangement.Hidden:
		case arrangement.DoneOn != "":
			step.BookBy, step.BookWhy = "", ""
		default:
			step.BookBy = arrangement.By
		}
	}
}

func isAppliance(name string) bool {
	return slices.ContainsFunc(applianceNames, func(word string) bool { return strings.Contains(name, word) })
}

func appliancesListed(items []store.ClientItem) []string {
	names := []string{}
	for _, item := range items {
		if !item.SizeOnly() && item.Status != store.ClientItemDelivered && isAppliance(item.Name) {
			names = append(names, item.Name)
		}
	}
	return names
}

func arrangementsForClient(c store.Case, plan store.MoveInPlan, arrangements []moveInArrangement) []moveInArrangement {
	if !plan.Shown || c.AcceptedAt != nil {
		return nil
	}
	shown := []moveInArrangement{}
	for _, arrangement := range arrangements {
		if arrangement.Hidden {
			continue
		}
		arrangement.LeftOut, arrangement.Own, arrangement.DaysBefore, arrangement.Suggested = "", false, nil, 0
		shown = append(shown, arrangement)
	}
	return shown
}

func (a *api) registerArrangements(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/cases/{id}/move-in/arrangements", a.requireDesigner(a.changeArrangement(func(ctx context.Context, caseID int64, _ string, input store.ArrangementInput) error {
		return a.store.AddArrangement(ctx, caseID, input)
	})))
	mux.HandleFunc("PUT /api/cases/{id}/move-in/arrangements/{key}", a.requireDesigner(a.changeArrangement(a.store.ChangeArrangement)))
	mux.HandleFunc("DELETE /api/cases/{id}/move-in/arrangements/{key}", a.requireDesigner(a.changeMoveIn(func(ctx context.Context, r *http.Request, caseID int64) error {
		return a.store.DropArrangement(ctx, caseID, r.PathValue("key"))
	})))
	mux.HandleFunc("POST /api/share/{token}/move-in-arrangements", a.limitShareWrite(a.markShareArrangement))
}

func (a *api) changeArrangement(change func(context.Context, int64, string, store.ArrangementInput) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var input store.ArrangementInput
		if decodeJSON(w, r, &input) {
			a.changeMoveIn(func(ctx context.Context, r *http.Request, caseID int64) error {
				return change(ctx, caseID, r.PathValue("key"), input)
			})(w, r)
		}
	}
}

func beforeAcceptance(c store.Case) bool {
	return c.AcceptedAt == nil
}

func (a *api) markShareArrangement(w http.ResponseWriter, r *http.Request) {
	link, ok := a.progressLinkFor(w, r, beforeAcceptance, "已經驗收，這張清單收起來了")
	if !ok {
		return
	}
	var input store.ArrangementDoneInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.MarkArrangementByClient(r.Context(), link.CaseID, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}
