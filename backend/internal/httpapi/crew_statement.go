package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type crewStatementView struct {
	Kind      store.ShareKind     `json:"kind"`
	Studio    *store.Studio       `json:"studio,omitempty"`
	Statement store.CrewStatement `json:"statement"`
}

func (a *api) rotateCrewStatementLink(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	token, err := a.store.RotateCrewStatementLink(r.Context(), id)
	respond(w, http.StatusOK, shareLinkResponse{Token: token}, err)
}

func (a *api) revokeCrewStatementLink(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.RevokeCrewStatementLink(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) serveCrewStatement(w http.ResponseWriter, r *http.Request, token string, stamp shareViewStamp) bool {
	statement, err := a.store.CrewStatementByToken(r.Context(), token)
	if errors.Is(err, store.ErrNotFound) {
		return false
	}
	if err != nil {
		writeStoreError(w, err)
		return true
	}
	view := crewStatementView{Kind: store.ShareCrewStatement, Statement: statement}
	studio, err := a.store.GetStudio(r.Context())
	if err != nil {
		writeStoreError(w, err)
		return true
	}
	studio = studio.ForClients().WithoutBankAccount()
	studio.TaxID = ""
	studio.Address = ""
	if !studio.IsEmpty() {
		view.Studio = &studio
	}
	body, err := json.Marshal(view)
	if err != nil {
		writeStoreError(w, err)
		return true
	}
	body = append(body, '\n')
	a.shareCache.store(token, body, stamp, a.store.Now())
	writeShareBody(w, body)
	return true
}
