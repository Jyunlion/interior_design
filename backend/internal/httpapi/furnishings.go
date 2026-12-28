package httpapi

import (
	"context"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type furnishingPlacement struct {
	On          string   `json:"on"`
	Name        string   `json:"name"`
	Fixed       bool     `json:"fixed,omitempty"`
	EstimateOn  string   `json:"estimateOn,omitempty"`
	Unconfirmed bool     `json:"unconfirmed,omitempty"`
	Waiting     []string `json:"waiting,omitempty"`
	Shown       bool     `json:"shown,omitempty"`
	Hidden      bool     `json:"hidden,omitempty"`
}

type caseFurnishings struct {
	CaseName   string              `json:"caseName"`
	ClientName string              `json:"clientName"`
	Archived   bool                `json:"archived,omitempty"`
	Placement  furnishingPlacement `json:"placement"`
	store.FurnishingList
}

func (a *api) registerFurnishings(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/furnishings":  a.listFurnishings,
		"POST /api/cases/{id}/furnishings": furnishingInput(a, a.store.AddFurnishings),
		"PUT /api/cases/{id}/furnishings":  furnishingInput(a, a.store.ChangeFurnishing),
		"POST /api/cases/{id}/furnishings/drop": furnishingInput(a, func(ctx context.Context, caseID int64, input store.FurnishingRef, _ store.FurnishingDays) error {
			return a.store.DropFurnishing(ctx, caseID, input)
		}),
		"POST /api/cases/{id}/furnishings/due": a.changeFurnishings(a.store.DateClientFurnishings),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func placementOf(plan caseMoveIn) (furnishingPlacement, store.FurnishingDays) {
	placement, days := furnishingPlacement{}, store.FurnishingDays{}
	for _, item := range plan.Items {
		switch domain.MoveInKind(item.Key) {
		case domain.MoveInFurniture:
			placement = furnishingPlacement{On: item.On, Name: item.Name, Fixed: item.Fixed, EstimateOn: item.EstimateOn, Unconfirmed: item.Unconfirmed, Waiting: item.Waiting,
				Shown: plan.Shown && !item.Hidden, Hidden: item.Hidden}
			days.Placement = item.On
		case domain.MoveInCurtainInstall:
			days.Curtains = item.On
		}
	}
	return placement, days
}

func (a *api) furnishingDays(ctx context.Context, caseID int64) (furnishingPlacement, store.FurnishingDays, error) {
	plan, err := a.caseMoveIn(ctx, caseID)
	if err != nil {
		return furnishingPlacement{}, store.FurnishingDays{}, err
	}
	placement, days := placementOf(plan)
	days.Today = a.todayInTaipei()
	return placement, days, nil
}

func (a *api) caseFurnishings(ctx context.Context, caseID int64) (caseFurnishings, error) {
	c, err := a.store.GetCase(ctx, caseID)
	if err != nil {
		return caseFurnishings{}, err
	}
	view := caseFurnishings{CaseName: c.Name, ClientName: c.ClientName, Archived: c.ArchivedAt != nil}
	ctx = store.WithCaseReads(store.WithLoadedCase(ctx, c), caseID)
	var found store.FurnishingSources
	var days store.FurnishingDays
	err = a.store.Together(ctx,
		func(ctx context.Context) (err error) {
			view.Placement, days, err = a.furnishingDays(ctx, caseID)
			return err
		},
		readByID(&found, caseID, a.store.FurnishingSources))
	if err != nil {
		return caseFurnishings{}, err
	}
	view.FurnishingList = found.List(days)
	return view, nil
}

func (a *api) listFurnishings(w http.ResponseWriter, r *http.Request) {
	if id, ok := pathID(w, r, "id"); ok {
		view, err := a.caseFurnishings(r.Context(), id)
		respond(w, http.StatusOK, view, err)
	}
}

func (a *api) changeFurnishings(change func(ctx context.Context, caseID int64, days store.FurnishingDays) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		_, days, err := a.furnishingDays(r.Context(), id)
		if err == nil {
			err = change(r.Context(), id, days)
		}
		if err != nil {
			writeStoreError(w, err)
			return
		}
		view, err := a.caseFurnishings(r.Context(), id)
		respond(w, http.StatusOK, view, err)
	}
}

func furnishingInput[I any](a *api, change func(ctx context.Context, caseID int64, input I, days store.FurnishingDays) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var input I
		if decodeJSON(w, r, &input) {
			a.changeFurnishings(func(ctx context.Context, caseID int64, days store.FurnishingDays) error {
				return change(ctx, caseID, input, days)
			})(w, r)
		}
	}
}
