package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerCabinets(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/cabinets":           listAction(a.store.CaseCabinets),
		"POST /api/cases/{id}/cabinets":          listInput(a.store.AddCabinets),
		"GET /api/cases/{id}/cabinets/sources":   listAction(a.store.CabinetSources),
		"POST /api/cases/{id}/cabinets/share":    listAction(a.store.ShareCabinets),
		"POST /api/cases/{id}/cabinets/reviewed": listAction(a.store.MarkCabinetsReviewed),
		"POST /api/cases/{id}/cabinets/reminded": listAction(a.store.RecordCabinetsReminder),
		"PUT /api/cabinets/{id}":                 listInput(a.store.UpdateCabinet),
		"DELETE /api/cabinets/{id}":              listAction(a.store.DeleteCabinet),

		"GET /api/cases/{id}/storage":            listAction(a.store.CaseStorageCheck),
		"PUT /api/cases/{id}/storage/belongings": listInput(a.store.SaveBelongings),
		"PUT /api/cases/{id}/storage/cabinets":   listInput(a.store.SetCabinetHolds),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

type confirmCabinetsRequest struct {
	Name string `json:"name"`
	store.CabinetsReply
}

func (a *api) confirmShareCabinets(w http.ResponseWriter, r *http.Request) {
	confirmSharedList(a, w, r, store.ShareCabinets, func(caseID int64, request confirmCabinetsRequest) error {
		return a.store.ConfirmCabinets(r.Context(), caseID, requester(r, request.Name), request.CabinetsReply)
	})
}

type askCabinetsChangeRequest struct {
	Message string `json:"message"`
	confirmCabinetsRequest
}

func (a *api) askShareCabinetsChange(w http.ResponseWriter, r *http.Request) {
	confirmSharedList(a, w, r, store.ShareCabinets, func(caseID int64, request askCabinetsChangeRequest) error {
		return a.store.AskCabinetsChange(r.Context(), caseID, requester(r, request.Name), request.Message, request.CabinetsReply)
	})
}
