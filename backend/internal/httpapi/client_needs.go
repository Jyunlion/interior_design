package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerNeeds(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/needs":           listAction(a.store.CaseNeeds),
		"POST /api/cases/{id}/needs":          listInput(a.store.AddNeeds),
		"POST /api/cases/{id}/needs/share":    listAction(a.store.ShareNeeds),
		"POST /api/cases/{id}/needs/reviewed": listAction(a.store.MarkNeedsReviewed),
		"POST /api/cases/{id}/needs/reminded": listAction(a.store.RecordNeedsReminder),
		"PUT /api/needs/{id}":                 listInput(a.store.UpdateNeed),
		"PUT /api/needs/{id}/status":          listInput(a.store.SetNeedStatus),
		"DELETE /api/needs/{id}":              listAction(a.store.DeleteNeed),

		"POST /api/needs/{id}/landings":        listInput(a.store.LinkNeed),
		"DELETE /api/need-landings/{id}":       listAction(a.store.UnlinkNeed),
		"POST /api/need-landings/{id}/checked": listAction(a.store.MarkLandingChecked),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

type confirmNeedsRequest struct {
	Name string `json:"name"`
	store.NeedsReply
}

func (a *api) confirmShareNeeds(w http.ResponseWriter, r *http.Request) {
	confirmSharedList(a, w, r, store.ShareNeeds, func(caseID int64, request confirmNeedsRequest) error {
		return a.store.ConfirmNeeds(r.Context(), caseID, requester(r, request.Name), request.NeedsReply)
	})
}

type askNeedsChangeRequest struct {
	Message string `json:"message"`
	confirmNeedsRequest
}

func (a *api) askShareNeedsChange(w http.ResponseWriter, r *http.Request) {
	confirmSharedList(a, w, r, store.ShareNeeds, func(caseID int64, request askNeedsChangeRequest) error {
		return a.store.AskNeedsChange(r.Context(), caseID, requester(r, request.Name), request.Message, request.NeedsReply)
	})
}
