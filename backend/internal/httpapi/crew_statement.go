package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type crewStatementView struct {
	Kind      store.ShareKind     `json:"kind"`
	Studio    *store.Studio       `json:"studio,omitempty"`
	Statement store.CrewStatement `json:"statement"`

	LatestReply *store.CrewStatementReply `json:"latestReply"`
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

func (a *api) registerCrewStatementShare(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/share/{token}/statement-reply", a.limitShareWrite(a.replyCrewStatement))
}

func (a *api) buildCrewStatementView(ctx context.Context, token string) (crewStatementView, error) {
	statement, err := a.store.CrewStatementByToken(ctx, token)
	if err != nil {
		return crewStatementView{}, err
	}
	view := crewStatementView{Kind: store.ShareCrewStatement, Statement: statement}
	contactID, err := a.store.CrewContactIDByStatementToken(ctx, token)
	if err != nil {
		return crewStatementView{}, err
	}
	if view.LatestReply, err = a.store.LatestCrewStatementReply(ctx, contactID); err != nil {
		return crewStatementView{}, err
	}
	studio, err := a.store.GetStudio(ctx)
	if err != nil {
		return crewStatementView{}, err
	}
	studio = studio.ForClients().WithoutBankAccount()
	studio.TaxID = ""
	studio.Address = ""
	if !studio.IsEmpty() {
		view.Studio = &studio
	}
	return view, nil
}

func (a *api) serveCrewStatement(w http.ResponseWriter, r *http.Request, token string, stamp shareViewStamp) bool {
	view, err := a.buildCrewStatementView(r.Context(), token)
	if errors.Is(err, store.ErrNotFound) {
		return false
	}
	if err != nil {
		writeStoreError(w, err)
		return true
	}
	var openRecordedAt time.Time
	if !a.authenticated(r) && a.recordShareOpen(r.Context(), token) {
		openRecordedAt = a.store.Now()
	}
	body, err := json.Marshal(view)
	if err != nil {
		writeStoreError(w, err)
		return true
	}
	body = append(body, '\n')
	a.shareCache.store(token, body, stamp, openRecordedAt)
	writeShareBody(w, body)
	return true
}

func (a *api) replyCrewStatement(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	token := r.PathValue("token")
	var input store.CrewStatementReplyInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.ReplyCrewStatement(r.Context(), token, input); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "link_not_found", "連結已失效，請向設計師索取新連結")
			return
		}
		writeStoreError(w, err)
		return
	}
	view, err := a.buildCrewStatementView(r.Context(), token)
	respond(w, http.StatusCreated, view, err)
}
