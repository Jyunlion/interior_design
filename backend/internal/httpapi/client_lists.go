package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func listAction[L any](act func(context.Context, int64) (L, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		list, err := act(r.Context(), id)
		respond(w, http.StatusOK, list, err)
	}
}

func listInput[T, L any](act func(context.Context, int64, T) (L, error)) http.HandlerFunc {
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

func confirmSharedList[T any](a *api, w http.ResponseWriter, r *http.Request, kind store.ShareKind, confirm func(caseID int64, request T) error) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	if link.Kind != kind {
		writeError(w, http.StatusBadRequest, "not_confirmable", "這個連結不需要確認")
		return
	}
	var request T
	if !decodeJSON(w, r, &request) {
		return
	}
	if err := confirm(link.CaseID, request); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func listTodo(kind clientTodoKind, title string, share store.ListShare, caseID int64) []clientTodo {
	if !share.Awaiting || share.Token == "" {
		return nil
	}
	return []clientTodo{{Kind: kind, Title: title, Token: share.Token, targetID: caseID,
		since: sentSince(share.SharedAt, share.ChangedAt), unsent: share.SharedAt == nil, remindedAt: share.LastRemindedAt, remindCount: share.RemindCount}}
}

type shareConfirmedList struct {
	Title       string     `json:"title"`
	ConfirmedAt *time.Time `json:"confirmedAt"`
	Token       string     `json:"token"`
}

func confirmedList(name string, share store.ListShare) *shareConfirmedList {
	if share.ConfirmedAt == nil || share.Token == "" {
		return nil
	}
	return &shareConfirmedList{Title: fmt.Sprintf("%s 第 %d 版", name, share.ConfirmedVersion), ConfirmedAt: share.ConfirmedAt, Token: share.Token}
}
