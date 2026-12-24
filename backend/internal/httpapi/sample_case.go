package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/samplecase"
)

type sampleCaseResponse struct {
	ID int64 `json:"id"`
}

func (a *api) registerSampleCase(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/sample-case", a.requireDesigner(a.createSampleCase))
	mux.HandleFunc("GET /api/sample-case/links", a.requireDesigner(a.sampleCaseLinks))
	mux.HandleFunc("DELETE /api/sample-case", a.requireDesigner(a.deleteSampleCase))
}

func (a *api) createSampleCase(w http.ResponseWriter, r *http.Request) {
	id, err := samplecase.Create(r.Context(), a.store)
	respond(w, http.StatusOK, sampleCaseResponse{ID: id}, err)
}

func (a *api) sampleCaseLinks(w http.ResponseWriter, r *http.Request) {
	links, err := a.store.SampleLinks(r.Context())
	respond(w, http.StatusOK, links, err)
}

func (a *api) deleteSampleCase(w http.ResponseWriter, r *http.Request) {
	if err := a.store.DeleteSampleCase(r.Context()); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
