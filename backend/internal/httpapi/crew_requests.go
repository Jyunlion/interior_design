package httpapi

import (
	"context"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareCrewRequest struct {
	ID        int64                   `json:"id"`
	Item      string                  `json:"item"`
	Quantity  string                  `json:"quantity"`
	NeededOn  string                  `json:"neededOn"`
	Requester string                  `json:"requester"`
	Status    store.CrewRequestStatus `json:"status"`
	Reply     string                  `json:"reply"`
	CreatedAt time.Time               `json:"createdAt"`
	HandledAt *time.Time              `json:"handledAt"`
	PhotoIDs  []int64                 `json:"photoIds"`
}

func (a *api) registerCrewRequests(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/crew-requests":      a.listCrewRequests,
		"POST /api/crew-requests/{id}/handle":    a.handleCrewRequest,
		"POST /api/crew-requests/{id}/reopen":    a.reopenCrewRequest,
		"POST /api/crew-requests/{id}/line-sent": a.recordCrewRequestLineSent,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/crew-request-photos", a.limitShareWrite(a.uploadCrewRequestPhoto))
	mux.HandleFunc("POST /api/share/{token}/crew-requests", a.limitShareWrite(a.submitCrewRequest))
}

func (a *api) shareCrewRequests(ctx context.Context, assignment store.CrewAssignment) ([]shareCrewRequest, error) {
	requests, err := a.store.ListAssignmentCrewRequests(ctx, assignment)
	if err != nil {
		return nil, err
	}
	shared := make([]shareCrewRequest, 0, len(requests))
	for _, request := range requests {
		shared = append(shared, shareCrewRequest{ID: request.ID, Item: request.Item, Quantity: request.Quantity, NeededOn: request.NeededOn,
			Requester: request.Requester, Status: request.Status, Reply: request.Reply, CreatedAt: request.CreatedAt, HandledAt: request.HandledAt,
			PhotoIDs: request.PhotoIDs})
	}
	return shared, nil
}

func (a *api) listCrewRequests(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	requests, err := a.store.ListCrewRequests(r.Context(), id)
	respond(w, http.StatusOK, requests, err)
}

func (a *api) handleCrewRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewRequestHandleInput
	if !decodeJSON(w, r, &input) {
		return
	}
	request, err := a.store.HandleCrewRequest(r.Context(), id, input)
	respond(w, http.StatusOK, request, err)
}

func (a *api) reopenCrewRequest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	request, err := a.store.ReopenCrewRequest(r.Context(), id)
	respond(w, http.StatusOK, request, err)
}

func (a *api) uploadCrewRequestPhoto(w http.ResponseWriter, r *http.Request) {
	_, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, store.MaxPhotoBytes+(1<<20))
	file, header, err := r.FormFile("photo")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "請選擇照片（15 MB 以內）")
		return
	}
	defer func() { _ = file.Close() }()
	a.shareUploads.Lock()
	photo, err := a.store.SaveCrewRequestPhoto(r.Context(), assignment, header.Header.Get("Content-Type"), file)
	a.shareUploads.Unlock()
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]int64{"id": photo.ID})
}

func (a *api) submitCrewRequest(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	var input store.CrewRequestInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.CreateCrewRequest(r.Context(), assignment, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusCreated, view, err)
}

func (a *api) recordCrewRequestLineSent(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	request, err := a.store.RecordCrewRequestLineSent(r.Context(), id)
	respond(w, http.StatusOK, request, err)
}
