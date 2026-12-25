package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type careGuidesRequest struct {
	Guides []store.CareGuideInput `json:"guides"`
}

func (a *api) registerCareGuides(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/care-guides":    a.listCareGuides,
		"PUT /api/care-guides":    a.replaceCareGuides,
		"DELETE /api/care-guides": a.resetCareGuides,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listCareGuides(w http.ResponseWriter, r *http.Request) {
	guides, err := a.store.ListCareGuides(r.Context())
	respondTemplates(w, guides, err, viewCareGuide)
}

func (a *api) replaceCareGuides(w http.ResponseWriter, r *http.Request) {
	var request careGuidesRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	guides, err := a.store.ReplaceCareGuides(r.Context(), request.Guides)
	respondTemplates(w, guides, err, viewCareGuide)
}

func (a *api) resetCareGuides(w http.ResponseWriter, r *http.Request) {
	guides, err := a.store.ResetCareGuides(r.Context())
	respondTemplates(w, guides, err, viewCareGuide)
}
