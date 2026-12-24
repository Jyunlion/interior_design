package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerQuickRecords(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/cases/{id}/quick-records", a.requireDesigner(a.createQuickRecord))
}

func (a *api) createQuickRecord(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.QuickRecordInput
	if !decodeJSON(w, r, &input) {
		return
	}
	record, err := a.store.RecordQuick(r.Context(), id, input)
	respond(w, http.StatusOK, record, err)
}
