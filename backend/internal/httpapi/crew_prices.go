package httpapi

import (
	"context"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerCrewPrices(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/crew-prices":              a.listCrewPrices,
		"POST /api/cases/{id}/crew-prices":             crewPriceCaseAction(a, a.store.AskCrewPrices),
		"POST /api/cases/{id}/crew-prices/seen":        crewPriceCaseAction(a, a.store.MarkCrewPricesSeen),
		"POST /api/cases/{id}/crew-prices/paste":       crewPriceCaseAction(a, a.store.PasteCrewPrice),
		"POST /api/crew-price-requests/{id}/crews":     crewPriceAction(a, a.store.AskMoreCrews),
		"PUT /api/crew-price-requests/{id}/quantities": crewPriceAction(a, a.store.UpdatePriceQuantities),
		"DELETE /api/crew-price-requests/{id}":         a.crewPriceCommand(a.store.DeletePriceRequest),
		"POST /api/crew-price-quotes/{id}/use":         crewPriceAction(a, a.store.UseCrewPrice),
		"POST /api/crew-price-quotes/{id}/link":        a.crewPriceCommand(a.store.RenewCrewPriceLink),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/crew-price", a.limitShareWrite(a.replyCrewPrice))
}

func (a *api) respondCrewPrices(w http.ResponseWriter, r *http.Request, caseID int64, err error) {
	if err != nil {
		writeStoreError(w, err)
		return
	}
	prices, err := a.store.CaseCrewPrices(r.Context(), caseID)
	respond(w, http.StatusOK, prices, err)
}

func (a *api) listCrewPrices(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	a.respondCrewPrices(w, r, id, nil)
}

func crewPriceCaseAction[T any](a *api, act func(ctx context.Context, caseID int64, input T) error) http.HandlerFunc {
	return crewPriceAction(a, func(ctx context.Context, caseID int64, input T) (int64, error) {
		return caseID, act(ctx, caseID, input)
	})
}

func crewPriceAction[T any](a *api, act func(ctx context.Context, id int64, input T) (int64, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		var input T
		if !decodeJSON(w, r, &input) {
			return
		}
		caseID, err := act(r.Context(), id, input)
		a.respondCrewPrices(w, r, caseID, err)
	}
}

func (a *api) crewPriceCommand(act func(ctx context.Context, id int64) (int64, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		caseID, err := act(r.Context(), id)
		a.respondCrewPrices(w, r, caseID, err)
	}
}

func (a *api) replyCrewPrice(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	if link.Kind != store.ShareCrewPrice {
		writeError(w, http.StatusBadRequest, "invalid", "這個連結不能填報價")
		return
	}
	var input store.CrewPriceReplyInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.ReplyCrewPrice(r.Context(), link, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}
