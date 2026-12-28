package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type workStandardsRequest struct {
	Lists []store.WorkStandardListInput `json:"lists"`
}

func (a *api) registerWorkStandards(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/work-standards", a.requireDesigner(a.listWorkStandards))
	mux.HandleFunc("PUT /api/work-standards", a.requireDesigner(a.replaceWorkStandards))
	mux.HandleFunc("DELETE /api/work-standards", a.requireDesigner(a.resetWorkStandards))
}

func (a *api) listWorkStandards(w http.ResponseWriter, r *http.Request) {
	lists, err := a.store.ListWorkStandards(r.Context())
	respondTemplates(w, lists, err, viewWorkStandard)
}

func (a *api) replaceWorkStandards(w http.ResponseWriter, r *http.Request) {
	var request workStandardsRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	lists, err := a.store.ReplaceWorkStandards(r.Context(), request.Lists)
	respondTemplates(w, lists, err, viewWorkStandard)
}

func (a *api) resetWorkStandards(w http.ResponseWriter, r *http.Request) {
	lists, err := a.store.ResetWorkStandards(r.Context())
	respondTemplates(w, lists, err, viewWorkStandard)
}
