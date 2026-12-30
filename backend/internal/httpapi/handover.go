package httpapi

import (
	"context"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const todoHandover clientTodoKind = "handover"

type caseHandover struct {
	store.Handover
	Token          string     `json:"token"`
	SharedAt       *time.Time `json:"sharedAt"`
	OpenedAt       *time.Time `json:"openedAt"`
	LastRemindedAt *time.Time `json:"lastRemindedAt"`
	RemindCount    int        `json:"remindCount"`

	HeldRetention *store.HeldRetention `json:"heldRetention,omitempty"`
}

type handoverReceivedRequest struct {
	Received bool     `json:"received"`
	Seen     []string `json:"seen"`
}

func (a *api) registerHandover(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/handover":           a.getCaseHandover,
		"POST /api/cases/{id}/handover-items":    a.createHandoverItem,
		"PUT /api/handover-items/{id}":           a.updateHandoverItem,
		"DELETE /api/handover-items/{id}":        a.deleteHandoverItem,
		"POST /api/cases/{id}/handover-link":     a.handoverLink,
		"POST /api/cases/{id}/handover-reminded": a.recordHandoverReminder,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/handover-items/{id}/received", a.limitShareWrite(a.markShareHandoverReceived))
}

func (a *api) getCaseHandover(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	view, err := a.caseHandoverView(r.Context(), id)
	respond(w, http.StatusOK, view, err)
}

func (a *api) caseHandoverView(ctx context.Context, caseID int64) (caseHandover, error) {
	handover, err := a.store.CaseHandover(ctx, caseID)
	if err != nil {
		return caseHandover{}, err
	}
	share, err := a.store.HandoverShare(ctx, caseID)
	if err != nil {
		return caseHandover{}, err
	}
	view := caseHandover{Handover: handover, Token: share.Token, SharedAt: share.SharedAt, LastRemindedAt: share.LastRemindedAt, RemindCount: share.RemindCount}
	if handover.SignedAt != nil {
		if view.HeldRetention, err = a.store.HeldRetention(ctx, caseID); err != nil {
			return view, err
		}
	}
	if share.Token == "" {
		return view, nil
	}
	opens, err := a.store.ListLinkOpens(ctx, caseID)
	for _, open := range opens {
		if open.Kind == store.ShareHandover && open.TargetID == caseID {
			opened := open.LastOpenedAt
			view.OpenedAt = &opened
		}
	}
	return view, err
}

func (a *api) createHandoverItem(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.HandoverItemInput
	if !decodeJSON(w, r, &input) {
		return
	}
	item, err := a.store.CreateHandoverItem(r.Context(), id, input)
	respond(w, http.StatusCreated, item, err)
}

func (a *api) updateHandoverItem(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.HandoverItemInput
	if !decodeJSON(w, r, &input) {
		return
	}
	item, err := a.store.UpdateHandoverItem(r.Context(), id, input)
	respond(w, http.StatusOK, item, err)
}

func (a *api) deleteHandoverItem(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteHandoverItem(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) handoverLink(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	token, err := a.store.EnsureHandoverLink(r.Context(), id)
	respond(w, http.StatusOK, shareLinkResponse{Token: token}, err)
}

func (a *api) recordHandoverReminder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	reminder, err := a.store.RecordHandoverReminder(r.Context(), id)
	respond(w, http.StatusOK, reminder, err)
}

func (a *api) markShareHandoverReceived(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	if link.Kind != store.ShareHandover {
		writeError(w, http.StatusBadRequest, "not_handover", "這個連結不能點交")
		return
	}
	itemID, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var request handoverReceivedRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	if err := a.store.SetHandoverItemReceived(r.Context(), link.CaseID, itemID, request.Received, request.Seen); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func handoverTodo(sources clientTodoSources) []clientTodo {
	share := sources.Handover
	if share.Token == "" || share.SignedAt != nil || share.Items == 0 {
		return nil
	}
	return []clientTodo{{Kind: todoHandover, Title: "交屋點交簽收", Count: share.Pending, Token: share.Token, targetID: sources.Case.ID,
		since: share.SharedAt, unsent: share.SharedAt == nil, remindedAt: share.LastRemindedAt, remindCount: share.RemindCount}}
}
