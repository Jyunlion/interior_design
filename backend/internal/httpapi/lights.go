package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerLights(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/lights":           listAction(a.store.CaseLights),
		"POST /api/cases/{id}/lights":          listInput(a.store.AddLights),
		"GET /api/cases/{id}/lights/sources":   listAction(a.store.LightSources),
		"POST /api/cases/{id}/lights/share":    listAction(a.store.ShareLights),
		"POST /api/cases/{id}/lights/reviewed": listAction(a.store.MarkLightsReviewed),
		"POST /api/cases/{id}/lights/reminded": listAction(a.store.RecordLightsReminder),
		"PUT /api/lights/{id}":                 listInput(a.store.UpdateLight),
		"DELETE /api/lights/{id}":              listAction(a.store.DeleteLight),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

type confirmLightsRequest struct {
	Name string `json:"name"`
	store.LightsReply
}

func (a *api) confirmShareLights(w http.ResponseWriter, r *http.Request) {
	confirmSharedList(a, w, r, store.ShareLights, func(caseID int64, request confirmLightsRequest) error {
		return a.store.ConfirmLights(r.Context(), caseID, requester(r, request.Name), request.LightsReply)
	})
}

type askLightsChangeRequest struct {
	Message string `json:"message"`
	confirmLightsRequest
}

func (a *api) askShareLightsChange(w http.ResponseWriter, r *http.Request) {
	confirmSharedList(a, w, r, store.ShareLights, func(caseID int64, request askLightsChangeRequest) error {
		return a.store.AskLightsChange(r.Context(), caseID, requester(r, request.Name), request.Message, request.LightsReply)
	})
}
