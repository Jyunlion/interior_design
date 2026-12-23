package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerOutlets(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/outlets":           listAction(a.store.CaseOutlets),
		"POST /api/cases/{id}/outlets":          listInput(a.store.AddOutlets),
		"GET /api/cases/{id}/outlets/sources":   listAction(a.store.OutletSources),
		"POST /api/cases/{id}/outlets/share":    listAction(a.store.ShareOutlets),
		"POST /api/cases/{id}/outlets/reviewed": listAction(a.store.MarkOutletsReviewed),
		"POST /api/cases/{id}/outlets/reminded": listAction(a.store.RecordOutletsReminder),
		"PUT /api/outlets/{id}":                 listInput(a.store.UpdateOutlet),
		"DELETE /api/outlets/{id}":              listAction(a.store.DeleteOutlet),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

type confirmOutletsRequest struct {
	Name string `json:"name"`
	store.OutletsReply
}

func (a *api) confirmShareOutlets(w http.ResponseWriter, r *http.Request) {
	confirmSharedList(a, w, r, store.ShareOutlets, func(caseID int64, request confirmOutletsRequest) error {
		return a.store.ConfirmOutlets(r.Context(), caseID, requester(r, request.Name), request.OutletsReply)
	})
}

type askOutletsChangeRequest struct {
	Message string `json:"message"`
	confirmOutletsRequest
}

func (a *api) askShareOutletsChange(w http.ResponseWriter, r *http.Request) {
	confirmSharedList(a, w, r, store.ShareOutlets, func(caseID int64, request askOutletsChangeRequest) error {
		return a.store.AskOutletsChange(r.Context(), caseID, requester(r, request.Name), request.Message, request.OutletsReply)
	})
}
