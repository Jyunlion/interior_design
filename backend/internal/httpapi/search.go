package httpapi

import "net/http"

func (a *api) registerSearch(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/search", a.requireDesigner(a.search))
	mux.HandleFunc("GET /api/search/answers", a.requireDesigner(a.searchAnswers))
}

func (a *api) search(w http.ResponseWriter, r *http.Request) {
	results, err := a.store.Search(r.Context(), r.URL.Query().Get("q"))
	respond(w, http.StatusOK, results, err)
}

func (a *api) searchAnswers(w http.ResponseWriter, r *http.Request) {
	answers, err := a.store.SearchAnswers(r.Context(), r.URL.Query().Get("q"))
	respond(w, http.StatusOK, answers, err)
}
