package httpapi

import (
	"context"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerCrewStandIns(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/schedule/{id}/stand-in":         a.standInCommand(func(_ context.Context, place store.StandInPlace) (int64, error) { return place.VisitID, nil }),
		"POST /api/schedule/{id}/stand-in/asks":   standInAction(a, onVisit(a.store.AskCrewsForVisit)),
		"POST /api/schedule/{id}/stand-in/seen":   standInAction(a, onVisit(a.store.MarkVisitAnswersSeen)),
		"POST /api/schedule/{id}/stand-in/phone":  standInAction(a, onVisit(a.store.MarkPhoneAnswer)),
		"POST /api/schedule/{id}/stand-in/choose": standInAction(a, a.store.ChooseStandIn),
		"POST /api/schedule/{id}/stand-in/told":   standInAction(a, onVisit(a.store.RecordStandInTold)),
		"POST /api/schedule/{id}/stand-in/undo":   a.standInCommand(a.store.UndoStandIn),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/crew-ask", a.limitShareWrite(a.answerVisitAsk))
}

func onVisit[T any](act func(ctx context.Context, place store.StandInPlace, input T) error) func(context.Context, store.StandInPlace, T) (int64, error) {
	return func(ctx context.Context, place store.StandInPlace, input T) (int64, error) {
		return place.VisitID, act(ctx, place, input)
	}
}

func standInAction[T any](a *api, act func(ctx context.Context, place store.StandInPlace, input T) (int64, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var input T
		if !decodeJSON(w, r, &input) {
			return
		}
		a.standInCommand(func(ctx context.Context, place store.StandInPlace) (int64, error) { return act(ctx, place, input) })(w, r)
	}
}

func (a *api) standInCommand(act func(ctx context.Context, place store.StandInPlace) (int64, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		place := store.StandInPlace{VisitID: id, CrewDates: store.CrewDates{StartsOn: r.URL.Query().Get("from"), EndsOn: r.URL.Query().Get("to")}}
		shown, err := act(r.Context(), place)
		if err != nil {
			writeStoreError(w, err)
			return
		}
		if shown != id {
			place = store.StandInPlace{VisitID: shown}
		}
		view, err := a.store.StandIn(r.Context(), place)
		respond(w, http.StatusOK, view, err)
	}
}

func (a *api) answerVisitAsk(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	if link.Kind != store.ShareCrewAsk {
		writeError(w, http.StatusBadRequest, "invalid", "這個連結不能回覆能不能來")
		return
	}
	var input store.VisitAnswerInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.AnswerVisitAsk(r.Context(), link, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}
