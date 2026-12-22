package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerNeeds(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/needs":           needsAction(a.store.CaseNeeds),
		"POST /api/cases/{id}/needs":          needsInput(a.store.AddNeeds),
		"POST /api/cases/{id}/needs/share":    needsAction(a.store.ShareNeeds),
		"POST /api/cases/{id}/needs/reviewed": needsAction(a.store.MarkNeedsReviewed),
		"POST /api/cases/{id}/needs/reminded": needsAction(a.store.RecordNeedsReminder),
		"PUT /api/needs/{id}":                 needsInput(a.store.UpdateNeed),
		"PUT /api/needs/{id}/status":          needsInput(a.store.SetNeedStatus),
		"DELETE /api/needs/{id}":              needsAction(a.store.DeleteNeed),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func needsAction(act func(context.Context, int64) (store.NeedList, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		list, err := act(r.Context(), id)
		respond(w, http.StatusOK, list, err)
	}
}

func needsInput[T any](act func(context.Context, int64, T) (store.NeedList, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		var input T
		if !decodeJSON(w, r, &input) {
			return
		}
		list, err := act(r.Context(), id, input)
		respond(w, http.StatusOK, list, err)
	}
}

type confirmNeedsRequest struct {
	Name string `json:"name"`
	store.NeedsReply
}

func (a *api) confirmShareNeeds(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	if link.Kind != store.ShareNeeds {
		writeError(w, http.StatusBadRequest, "not_confirmable", "這個連結不需要確認")
		return
	}
	var request confirmNeedsRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	if err := a.store.ConfirmNeeds(r.Context(), link.CaseID, requester(r, request.Name), request.NeedsReply); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func needsTodo(sources clientTodoSources) []clientTodo {
	share := sources.NeedsShare
	if !share.Awaiting || share.Token == "" {
		return nil
	}
	return []clientTodo{{Kind: todoNeeds, Title: "依空間整理的需求", Token: share.Token, targetID: sources.Case.ID,
		since: sentSince(share.SharedAt, share.ChangedAt), unsent: share.SharedAt == nil, remindedAt: share.LastRemindedAt, remindCount: share.RemindCount}}
}

type shareConfirmedNeeds struct {
	Title       string     `json:"title"`
	ConfirmedAt *time.Time `json:"confirmedAt"`
	Token       string     `json:"token"`
}

func confirmedNeeds(share store.NeedsShare) *shareConfirmedNeeds {
	if share.ConfirmedAt == nil || share.Token == "" {
		return nil
	}
	return &shareConfirmedNeeds{Title: fmt.Sprintf("需求清單 第 %d 版", share.ConfirmedVersion), ConfirmedAt: share.ConfirmedAt, Token: share.Token}
}
