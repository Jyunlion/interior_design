package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) laterItems(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	listed, err := a.store.LaterItems(r.Context(), id)
	respond(w, http.StatusOK, listed, err)
}

func (a *api) postponeItems(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.LaterItemsInput
	if !decodeJSON(w, r, &input) {
		return
	}
	listed, err := a.store.PostponeItems(r.Context(), id, input)
	respond(w, http.StatusOK, listed, err)
}

func (a *api) dropLaterItem(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	listed, err := a.store.DropLaterItem(r.Context(), id, r.PathValue("key"))
	respond(w, http.StatusOK, listed, err)
}
