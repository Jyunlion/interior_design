package httpapi

import (
	"context"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerPayouts(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"PUT /api/crew-contacts/{id}/bank-account":    a.setCrewBankAccount,
		"DELETE /api/crew-contacts/{id}/bank-account": a.deleteCrewBankAccount,

		"GET /api/payouts":               a.getPayouts,
		"POST /api/payouts":              a.startPayouts,
		"POST /api/payouts/finish":       a.finishPayouts,
		"POST /api/payouts/{id}/paid":    a.payPayout,
		"POST /api/payouts/{id}/undo":    a.changePayoutWith(a.store.UndoPayout),
		"POST /api/payouts/{id}/refresh": a.changePayoutWith(a.store.RefreshPayout),
		"POST /api/payouts/{id}/told":    a.changePayoutWith(a.store.TellPayout),
		"DELETE /api/payouts/{id}":       a.changePayoutWith(a.store.DropPayout),
		"PUT /api/pay-notices":           a.settlePayNotices,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) setCrewBankAccount(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewBankAccount
	if !decodeJSON(w, r, &input) {
		return
	}
	account, err := a.store.SetCrewBankAccount(r.Context(), id, input)
	respond(w, http.StatusOK, account, err)
}

func (a *api) deleteCrewBankAccount(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteCrewBankAccount(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) getPayouts(w http.ResponseWriter, r *http.Request) {
	a.respondPayouts(w, r, nil)
}

func (a *api) respondPayouts(w http.ResponseWriter, r *http.Request, err error) {
	if err != nil {
		writeStoreError(w, err)
		return
	}
	board, err := a.store.PayoutBoard(r.Context())
	respond(w, http.StatusOK, board, err)
}

func (a *api) startPayouts(w http.ResponseWriter, r *http.Request) {
	var input store.PayoutsInput
	if !decodeJSON(w, r, &input) {
		return
	}
	a.respondPayouts(w, r, a.store.StartPayouts(r.Context(), input))
}

func (a *api) finishPayouts(w http.ResponseWriter, r *http.Request) {
	var input store.PayoutsFinishInput
	if !decodeJSON(w, r, &input) {
		return
	}
	a.respondPayouts(w, r, a.store.FinishPayouts(r.Context(), input))
}

func (a *api) settlePayNotices(w http.ResponseWriter, r *http.Request) {
	var input store.PayNoticesInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.SettlePayNotices(r.Context(), input); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) payPayout(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.PayoutPaidInput
	if !decodeJSON(w, r, &input) {
		return
	}
	a.respondPayouts(w, r, a.store.PayPayout(r.Context(), id, input))
}

func (a *api) changePayoutWith(change func(context.Context, int64) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		a.respondPayouts(w, r, change(r.Context(), id))
	}
}
