package httpapi

import "net/http"

func (a *api) listLinkOpens(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	opens, err := a.store.ListLinkOpens(r.Context(), id)
	respond(w, http.StatusOK, opens, err)
}
