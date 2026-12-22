package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type warrantyCheckinView struct {
	store.WarrantyCheckin
	ProgressToken string `json:"progressToken"`
}

func (a *api) registerWarrantyCheckin(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/cases/{id}/warranty-checkin", a.requireDesigner(a.getWarrantyCheckin))
	mux.HandleFunc("POST /api/cases/{id}/warranty-checkin-sent", a.requireDesigner(a.recordWarrantyCheckin))
}

func (a *api) warrantyCheckinView(r *http.Request, id int64, checkin store.WarrantyCheckin) warrantyCheckinView {
	return warrantyCheckinView{WarrantyCheckin: checkin, ProgressToken: a.store.ActiveShareToken(r.Context(), store.ShareProgress, id)}
}

func (a *api) getWarrantyCheckin(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	checkin, err := a.store.WarrantyCheckin(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, a.warrantyCheckinView(r, id, checkin))
}

func (a *api) recordWarrantyCheckin(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	checkin, err := a.store.RecordWarrantyCheckin(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, a.warrantyCheckinView(r, id, checkin))
}
