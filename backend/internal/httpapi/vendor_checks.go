package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerVendorChecks(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/vendor-checks":            a.getVendorMonth,
		"GET /api/vendor-checks/statement":  a.getVendorStatement,
		"PUT /api/vendor-checks":            a.saveVendorCheck,
		"POST /api/vendor-checks/paid":      a.payVendorCheck,
		"POST /api/vendor-checks/{id}/undo": a.undoVendorCheck,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) getVendorMonth(w http.ResponseWriter, r *http.Request) {
	month, err := a.store.VendorMonth(r.Context(), r.URL.Query().Get("month"))
	respond(w, http.StatusOK, month, err)
}

func (a *api) getVendorStatement(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	a.respondVendorStatement(w, r, query.Get("month"), query.Get("vendor"), nil)
}

func (a *api) respondVendorStatement(w http.ResponseWriter, r *http.Request, month, vendor string, err error) {
	if err != nil {
		writeStoreError(w, err)
		return
	}
	statement, err := a.store.VendorStatement(r.Context(), month, vendor)
	respond(w, http.StatusOK, statement, err)
}

func (a *api) saveVendorCheck(w http.ResponseWriter, r *http.Request) {
	var input store.VendorCheckInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.SaveVendorCheck(r.Context(), input); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) payVendorCheck(w http.ResponseWriter, r *http.Request) {
	var input store.VendorCheckPayInput
	if !decodeJSON(w, r, &input) {
		return
	}
	a.respondVendorStatement(w, r, input.Month, input.Vendor, a.store.PayVendorCheck(r.Context(), input))
}

func (a *api) undoVendorCheck(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	month, vendor, err := a.store.UndoVendorCheck(r.Context(), id)
	a.respondVendorStatement(w, r, month, vendor, err)
}
