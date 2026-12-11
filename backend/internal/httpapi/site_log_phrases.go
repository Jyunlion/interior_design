package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerSiteLogPhrases(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/site-log-phrases":         a.listSiteLogPhrases,
		"POST /api/site-log-phrases":        a.createSiteLogPhrase,
		"DELETE /api/site-log-phrases/{id}": a.deleteSiteLogPhrase,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listSiteLogPhrases(w http.ResponseWriter, r *http.Request) {
	phrases, err := a.store.ListSiteLogPhrases(r.Context())
	respond(w, http.StatusOK, phrases, err)
}

func (a *api) createSiteLogPhrase(w http.ResponseWriter, r *http.Request) {
	var input store.SiteLogPhraseInput
	if !decodeJSON(w, r, &input) {
		return
	}
	phrase, err := a.store.CreateSiteLogPhrase(r.Context(), input)
	respond(w, http.StatusCreated, phrase, err)
}

func (a *api) deleteSiteLogPhrase(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteSiteLogPhrase(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
