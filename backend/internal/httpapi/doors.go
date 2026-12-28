package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerDoors(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/doors":           listAction(a.store.CaseDoors),
		"POST /api/cases/{id}/doors":          listInput(a.store.AddDoors),
		"GET /api/cases/{id}/doors/sources":   listAction(a.store.DoorSources),
		"POST /api/cases/{id}/doors/share":    listAction(a.store.ShareDoors),
		"POST /api/cases/{id}/doors/reviewed": listAction(a.store.MarkDoorsReviewed),
		"POST /api/cases/{id}/doors/reminded": listAction(a.store.RecordDoorsReminder),
		"PUT /api/doors/{id}":                 listInput(a.store.UpdateDoor),
		"DELETE /api/doors/{id}":              listAction(a.store.DeleteDoor),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

type confirmDoorsRequest struct {
	Name string `json:"name"`
	store.DoorsReply
}

func (a *api) confirmShareDoors(w http.ResponseWriter, r *http.Request) {
	confirmSharedList(a, w, r, store.ShareDoors, func(caseID int64, request confirmDoorsRequest) error {
		return a.store.ConfirmDoors(r.Context(), caseID, requester(r, request.Name), request.DoorsReply)
	})
}

type askDoorsChangeRequest struct {
	Message string `json:"message"`
	confirmDoorsRequest
}

func (a *api) askShareDoorsChange(w http.ResponseWriter, r *http.Request) {
	confirmSharedList(a, w, r, store.ShareDoors, func(caseID int64, request askDoorsChangeRequest) error {
		return a.store.AskDoorsChange(r.Context(), caseID, requester(r, request.Name), request.Message, request.DoorsReply)
	})
}
