package httpapi

import (
	"context"
	"net/http"
	"strconv"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerEstimates(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/estimates":           a.listEstimates,
		"POST /api/cases/{id}/estimates":          a.startEstimate,
		"GET /api/cases/{id}/estimate-suggestion": a.suggestEstimate,
		"PUT /api/estimates/{id}":                 a.updateEstimate,
		"DELETE /api/estimates/{id}":              a.deleteEstimate,
		"POST /api/estimates/{id}/send":           a.estimateAction(a.store.SendEstimate),
		"POST /api/estimates/{id}/withdraw":       a.estimateAction(a.store.WithdrawEstimate),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) estimateAction(act func(context.Context, int64) (store.Estimate, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		estimate, err := act(r.Context(), id)
		respond(w, http.StatusOK, estimate, err)
	}
}

func (a *api) listEstimates(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	estimates, err := a.store.CaseEstimates(r.Context(), id)
	respond(w, http.StatusOK, estimates, err)
}

func (a *api) startEstimate(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	estimate, err := a.store.StartEstimate(r.Context(), id)
	respond(w, http.StatusCreated, estimate, err)
}

func (a *api) suggestEstimate(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	query := r.URL.Query()
	areaMilli, err := strconv.ParseInt(query.Get("areaMilli"), 10, 64)
	if err != nil {
		areaMilli = -1
	}
	suggestion, err := a.store.SuggestEstimate(r.Context(), id, store.EstimateSuggestionInput{
		AreaMilli: areaMilli, HouseType: store.IntakeHouseType(query.Get("houseType")), Level: domain.EstimateLevel(query.Get("level")),
	})
	respond(w, http.StatusOK, suggestion, err)
}

func (a *api) updateEstimate(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.EstimateInput
	if !decodeJSON(w, r, &input) {
		return
	}
	estimate, err := a.store.UpdateEstimate(r.Context(), id, input)
	respond(w, http.StatusOK, estimate, err)
}

func (a *api) deleteEstimate(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteEstimate(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type shareEstimateLine struct {
	Name string `json:"name"`
	domain.EstimateRange
}

type shareEstimate struct {
	Version       int                   `json:"version"`
	AreaMilli     int64                 `json:"areaMilli"`
	HouseType     store.IntakeHouseType `json:"houseType"`
	Level         domain.EstimateLevel  `json:"level"`
	TaxRate       int                   `json:"taxRate"`
	Included      []shareEstimateLine   `json:"included"`
	Excluded      []string              `json:"excluded"`
	Subtotal      domain.EstimateRange  `json:"subtotal"`
	Tax           domain.EstimateRange  `json:"tax"`
	Total         domain.EstimateRange  `json:"total"`
	Raises        string                `json:"raises"`
	Lowers        string                `json:"lowers"`
	SentAt        *time.Time            `json:"sentAt"`
	QuoteSent     bool                  `json:"quoteSent"`
	LatestVersion int                   `json:"latestVersion"`
	LatestToken   string                `json:"latestToken,omitempty"`
}

func clientEstimate(estimate store.Estimate) *shareEstimate {
	view := &shareEstimate{
		Version: estimate.Version, AreaMilli: estimate.AreaMilli, HouseType: estimate.HouseType, Level: estimate.Level, TaxRate: estimate.TaxRate,
		Included: []shareEstimateLine{}, Excluded: []string{}, Subtotal: estimate.Subtotal, Tax: estimate.Tax, Total: estimate.Total,
		Raises: estimate.Raises, Lowers: estimate.Lowers, SentAt: estimate.SentAt, LatestVersion: estimate.Version,
	}
	for _, line := range estimate.Lines {
		if line.Included {
			view.Included = append(view.Included, shareEstimateLine{Name: line.Name, EstimateRange: domain.EstimateRange{Low: line.Low, High: line.High}})
		} else {
			view.Excluded = append(view.Excluded, line.Name)
		}
	}
	return view
}

type sharePriorEstimate struct {
	Total   domain.EstimateRange `json:"total"`
	TaxRate int                  `json:"taxRate"`
	Token   string               `json:"token"`
}

func (a *api) priorEstimate(ctx context.Context, quote store.Quote) (*sharePriorEstimate, error) {
	estimate, err := a.store.EstimateBeforeQuote(ctx, quote)
	if err != nil || estimate == nil {
		return nil, err
	}
	return &sharePriorEstimate{Total: estimate.Total, TaxRate: estimate.TaxRate, Token: estimate.ShareToken}, nil
}

func (a *api) buildShareEstimate(ctx context.Context, link store.ShareLink) (*shareEstimate, error) {
	estimate, err := a.store.GetEstimate(ctx, link.TargetID)
	if err != nil {
		return nil, err
	}
	view := clientEstimate(estimate)
	if view.QuoteSent, err = a.store.QuoteReachedClient(ctx, estimate.CaseID); err != nil {
		return nil, err
	}
	if estimate.Superseded {
		latest, err := a.store.LatestGivenEstimate(ctx, estimate.CaseID)
		if err != nil {
			return nil, err
		}
		view.LatestVersion, view.LatestToken = latest.Version, latest.ShareToken
	}
	return view, nil
}
