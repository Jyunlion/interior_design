package httpapi

import (
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) listUninvoicedPayments(w http.ResponseWriter, r *http.Request) {
	var monthStart *time.Time
	if month := r.URL.Query().Get("month"); month != "" {
		start, err := store.ParseLedgerMonth(month)
		if err != nil {
			writeStoreError(w, err)
			return
		}
		monthStart = &start
	}
	payments, err := a.store.UninvoicedPayments(r.Context(), monthStart)
	respond(w, http.StatusOK, payments, err)
}
