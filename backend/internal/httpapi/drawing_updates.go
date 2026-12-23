package httpapi

import (
	"context"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type caseDrawingViews struct {
	Crews []store.CrewDrawingStatus `json:"crews"`
	Views []store.CrewDrawingView   `json:"views"`
}

type shareDrawingUpdate struct {
	store.DrawingVersionRef
	Title    string                   `json:"title"`
	Changes  []store.DrawingChange    `json:"changes"`
	Previous *store.DrawingVersionRef `json:"previous"`
}

type shareDrawingView struct {
	DocumentID int64     `json:"documentId"`
	At         time.Time `json:"at"`
	By         string    `json:"by"`
}

func shareDrawingUpdates(statuses []store.CrewDrawingStatus) []shareDrawingUpdate {
	updates := []shareDrawingUpdate{}
	for _, status := range statuses {
		if status.State == store.DrawingWaiting {
			updates = append(updates, shareDrawingUpdate{DrawingVersionRef: status.DrawingVersionRef, Title: status.Title, Changes: status.Changes, Previous: status.Previous})
		}
	}
	return updates
}

func shareDrawingViews(statuses []store.CrewDrawingStatus) []shareDrawingView {
	views := []shareDrawingView{}
	for _, status := range statuses {
		if status.SeenAt != nil && status.SeenVersion == status.Version {
			views = append(views, shareDrawingView{DocumentID: status.DocumentID, At: *status.SeenAt, By: status.SeenBy})
		}
	}
	return views
}

func (a *api) listDrawingViews(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	crews, err := a.store.CrewDrawingStatuses(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	views, err := a.store.ListCrewDrawingViews(r.Context(), id)
	respond(w, http.StatusOK, caseDrawingViews{Crews: crews, Views: views}, err)
}

func (a *api) confirmDrawingView(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	var input store.DrawingViewInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.ConfirmDrawingView(r.Context(), assignment, input.DocumentID, requester(r, input.Name)); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func (a *api) comparableDrawing(ctx context.Context, link store.ShareLink, document store.CaseDocument) bool {
	if link.Kind != store.ShareCrew {
		return false
	}
	assignment, err := a.store.GetCrewAssignment(ctx, link.TargetID)
	if err != nil {
		return false
	}
	comparable, err := a.store.CrewMayCompareDrawing(ctx, assignment, document.ID)
	return err == nil && comparable
}
