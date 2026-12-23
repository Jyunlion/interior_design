package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) quoteUsualItems(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	usual, err := a.store.QuoteUsualItems(r.Context(), id)
	respond(w, http.StatusOK, usual, err)
}

func (a *api) markQuoteItemsUnneeded(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.UnneededItemsInput
	if !decodeJSON(w, r, &input) {
		return
	}
	unneeded, err := a.store.MarkQuoteItemsUnneeded(r.Context(), id, input)
	respond(w, http.StatusOK, unneeded, err)
}
