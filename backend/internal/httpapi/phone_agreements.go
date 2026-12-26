package httpapi

import (
	"context"
	"net/http"
	"strconv"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerPhoneAgreements(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/phone-agreements/draft":        a.draftPhoneAgreement,
		"POST /api/phone-agreements":             a.recordPhoneAgreement,
		"POST /api/phone-agreements/{id}/told":   a.changePhoneAgreement(a.store.MarkPhoneAgreementTold),
		"DELETE /api/phone-agreements/{id}/told": a.changePhoneAgreement(a.store.ForgetPhoneAgreementTold),
		"DELETE /api/phone-agreements/{id}":      a.changePhoneAgreement(a.store.DeletePhoneAgreement),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) draftPhoneAgreement(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	visitID, _ := strconv.ParseInt(query.Get("visit"), 10, 64)
	contactID, _ := strconv.ParseInt(query.Get("contact"), 10, 64)
	draft, err := a.store.PhoneAgreementDraft(r.Context(), store.PhoneAgreementPlace{VisitID: visitID, ContactID: contactID})
	respond(w, http.StatusOK, draft, err)
}

func (a *api) recordPhoneAgreement(w http.ResponseWriter, r *http.Request) {
	var input store.PhoneAgreementInput
	if !decodeJSON(w, r, &input) {
		return
	}
	agreement, err := a.store.RecordPhoneAgreement(r.Context(), input)
	respond(w, http.StatusCreated, agreement, err)
}

func (a *api) changePhoneAgreement(change func(ctx context.Context, id int64) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		if err := change(r.Context(), id); err != nil {
			writeStoreError(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}
