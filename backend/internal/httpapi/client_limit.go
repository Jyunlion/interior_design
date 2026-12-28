package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) setClientLimit(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ClientLimitInput
	if !decodeJSON(w, r, &input) {
		return
	}
	saved, err := a.store.SetClientLimit(r.Context(), id, input)
	respond(w, http.StatusOK, saved, err)
}
