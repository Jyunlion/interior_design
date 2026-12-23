package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) getShareFinalDesign(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	if link.Kind != store.ShareProgress {
		writeError(w, http.StatusNotFound, "not_found", "這個連結沒有定案內容")
		return
	}
	c, err := a.store.GetCase(r.Context(), link.CaseID)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	agreed, err := a.store.AgreedDesign(r.Context(), c)
	respond(w, http.StatusOK, agreed, err)
}
