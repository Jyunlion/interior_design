package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerQuoteBundles(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/quote-bundles":            a.listQuoteBundles,
		"POST /api/quote-bundles":           a.createQuoteBundle,
		"PUT /api/quote-bundles/{id}":       a.renameQuoteBundle,
		"DELETE /api/quote-bundles/{id}":    a.deleteQuoteBundle,
		"GET /api/quote-bundles/{id}/items": a.quoteBundleItems,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listQuoteBundles(w http.ResponseWriter, r *http.Request) {
	bundles, err := a.store.ListQuoteBundles(r.Context())
	respond(w, http.StatusOK, bundles, err)
}

func (a *api) createQuoteBundle(w http.ResponseWriter, r *http.Request) {
	var input store.QuoteBundleInput
	if !decodeJSON(w, r, &input) {
		return
	}
	bundle, err := a.store.CreateQuoteBundle(r.Context(), input)
	respond(w, http.StatusCreated, bundle, err)
}

func (a *api) renameQuoteBundle(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.QuoteBundleNameInput
	if !decodeJSON(w, r, &input) {
		return
	}
	bundle, err := a.store.RenameQuoteBundle(r.Context(), id, input)
	respond(w, http.StatusOK, bundle, err)
}

func (a *api) deleteQuoteBundle(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteQuoteBundle(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) quoteBundleItems(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	items, err := a.store.QuoteBundleItemsWithCatalogPrices(r.Context(), id)
	respond(w, http.StatusOK, items, err)
}
