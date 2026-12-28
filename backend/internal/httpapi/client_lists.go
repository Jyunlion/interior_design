package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"slices"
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

type openListBrief struct {
	Kind      clientTodoKind `json:"kind"`
	Undecided int            `json:"undecided"`
}

func listTodo(kind clientTodoKind, title string, share store.ListShare, caseID int64) []clientTodo {
	if share.Token != "" && share.Asked {
		return []clientTodo{{Kind: kind, Title: title, Token: share.Token, targetID: caseID, Asked: true}}
	}
	if share.Token != "" && share.Awaiting && share.LeftOpen() {
		return []clientTodo{{Kind: kind, Title: title, Token: share.Token, targetID: caseID, Revising: true}}
	}
	if share.Token == "" || (!share.Awaiting && !share.Unsent) {
		return nil
	}
	todo := clientTodo{Kind: kind, Title: title, Token: share.Token, targetID: caseID, hidden: !share.Awaiting, unsent: share.SharedAt == nil || !share.Awaiting,
		edited: share.SharedAt != nil && share.Unsent, remindedAt: share.LastRemindedAt, remindCount: share.RemindCount}
	if !todo.unsent {
		todo.since = sentSince(share.SharedAt, share.ChangedAt)
	}
	return []clientTodo{todo}
}

func shownToClient(todos []clientTodo) []clientTodo {
	return slices.DeleteFunc(todos, func(todo clientTodo) bool { return todo.hidden })
}

func waitingForClient(todos []clientTodo) []clientTodo {
	return slices.DeleteFunc(todos, func(todo clientTodo) bool { return todo.Asked || todo.Revising || todo.clientOnly })
}

func (view shareView) hasUnsentList() bool {
	return (view.Needs != nil && view.Needs.Drafting) || (view.Outlets != nil && view.Outlets.Drafting) || (view.Cabinets != nil && view.Cabinets.Drafting) || (view.Lights != nil && view.Lights.Drafting) || (view.Doors != nil && view.Doors.Drafting) || (view.Aircons != nil && view.Aircons.Drafting)
}

func (a *api) previewList(ctx context.Context, link store.ShareLink, view *shareView) error {
	switch link.Kind {
	case store.ShareNeeds:
		needs, err := a.store.PreviewNeeds(ctx, link.CaseID)
		view.Needs = &needs
		return err
	case store.ShareOutlets:
		outlets, err := a.store.PreviewOutlets(ctx, link.CaseID)
		view.Outlets = &outlets
		return err
	case store.ShareCabinets:
		cabinets, err := a.store.PreviewCabinets(ctx, link.CaseID)
		view.Cabinets = &cabinets
		return err
	case store.ShareLights:
		lights, err := a.store.PreviewLights(ctx, link.CaseID)
		view.Lights = &lights
		return err
	case store.ShareDoors:
		doors, err := a.store.PreviewDoors(ctx, link.CaseID)
		view.Doors = &doors
		return err
	case store.ShareAircons:
		aircons, err := a.store.PreviewAircons(ctx, link.CaseID)
		view.Aircons = &aircons
		return err
	}
	return nil
}

func attachClientList[T any](ctx context.Context, a *api, view *shareView, into **T, c store.Case, link store.ShareLink, read func(context.Context, int64) (T, error)) error {
	var list T
	var questions []store.ClientRequest
	err := a.store.Together(ctx, readByID(&list, c.ID, read),
		readInto(&questions, func(ctx context.Context) ([]store.ClientRequest, error) {
			return a.store.ListDocumentQuestions(ctx, c.ID, documentSource(link))
		}))
	*into, view.Questions = &list, shareQuestionsFor(c, questions, true)
	return err
}

type shareConfirmedList struct {
	Title       string     `json:"title"`
	ConfirmedAt *time.Time `json:"confirmedAt"`
	Token       string     `json:"token"`
	Undecided   int        `json:"undecided,omitempty"`
}

func confirmedList(name string, share store.ListShare) *shareConfirmedList {
	if share.ConfirmedAt == nil || share.Token == "" {
		return nil
	}
	list := &shareConfirmedList{Title: fmt.Sprintf("%s 第 %d 版", name, share.ConfirmedVersion), ConfirmedAt: share.ConfirmedAt, Token: share.Token}
	if share.LeftOpen() {
		list.Undecided = share.Undecided
	}
	return list
}

func listsLeftOpen(sources clientTodoSources) []openListBrief {
	left := []openListBrief{}
	for _, list := range []struct {
		kind  clientTodoKind
		share store.ListShare
	}{{todoOutlets, sources.OutletsShare}, {todoLights, sources.LightsShare}, {todoCabinets, sources.CabinetsShare}, {todoDoors, sources.DoorsShare}, {todoAircons, sources.AirconsShare}} {
		if list.share.LeftOpen() {
			left = append(left, openListBrief{Kind: list.kind, Undecided: list.share.Undecided})
		}
	}
	return left
}
