package httpapi

import "net/http"

func (a *api) nextQuoteTerms(w http.ResponseWriter, r *http.Request) {
	next, err := a.store.NextQuoteTerms(r.Context())
	respond(w, http.StatusOK, next, err)
}
