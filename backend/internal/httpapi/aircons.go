package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerAircons(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/aircons":           listAction(a.store.CaseAircons),
		"POST /api/cases/{id}/aircons":          listInput(a.store.AddAircons),
		"GET /api/cases/{id}/aircons/sources":   listAction(a.store.AirconSources),
		"POST /api/cases/{id}/aircons/share":    listAction(a.store.ShareAircons),
		"POST /api/cases/{id}/aircons/reviewed": listAction(a.store.MarkAirconsReviewed),
		"POST /api/cases/{id}/aircons/reminded": listAction(a.store.RecordAirconsReminder),
		"PUT /api/aircons/{id}":                 listInput(a.store.UpdateAircon),
		"DELETE /api/aircons/{id}":              listAction(a.store.DeleteAircon),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

type confirmAirconsRequest struct {
	Name string `json:"name"`
	store.AirconsReply
}

func (a *api) confirmShareAircons(w http.ResponseWriter, r *http.Request) {
	confirmSharedList(a, w, r, store.ShareAircons, func(caseID int64, request confirmAirconsRequest) error {
		return a.store.ConfirmAircons(r.Context(), caseID, requester(r, request.Name), request.AirconsReply)
	})
}

type askAirconsChangeRequest struct {
	Message string `json:"message"`
	confirmAirconsRequest
}

func (a *api) askShareAirconsChange(w http.ResponseWriter, r *http.Request) {
	confirmSharedList(a, w, r, store.ShareAircons, func(caseID int64, request askAirconsChangeRequest) error {
		return a.store.AskAirconsChange(r.Context(), caseID, requester(r, request.Name), request.Message, request.AirconsReply)
	})
}
