package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerCrewShare(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/share/{token}/crew-photos", a.limitShareWrite(a.uploadCrewPhoto))
	mux.HandleFunc("POST /api/share/{token}/done-photos/{photoId}/remove", a.limitShareWrite(a.removeCrewDonePhoto))
	mux.HandleFunc("POST /api/share/{token}/done", a.limitShareWrite(a.reportCrewDone))
	mux.HandleFunc("POST /api/share/{token}/reschedule", a.limitShareWrite(a.requestCrewReschedule))
	mux.HandleFunc("POST /api/share/{token}/leftover-done", a.limitShareWrite(a.reportCrewLeftoverDone))
	mux.HandleFunc("POST /api/share/{token}/rework-done", a.limitShareWrite(a.reportCrewReworkDone))
	mux.HandleFunc("POST /api/share/{token}/changes-seen", a.limitShareWrite(a.markCrewChangesSeen))
	mux.HandleFunc("POST /api/share/{token}/pay-ack", a.limitShareWrite(a.acknowledgeCrewPay))
	mux.HandleFunc("POST /api/share/{token}/work-orders/{id}/confirm", a.limitShareWrite(a.confirmCrewWorkOrder))
	mux.HandleFunc("POST /api/share/{token}/work-orders/{id}/object", a.limitShareWrite(a.objectToCrewWorkOrder))
	mux.HandleFunc("POST /api/share/{token}/labor-days", a.limitShareWrite(a.reportCrewLaborDay))
	mux.HandleFunc("POST /api/share/{token}/punch-items/{id}/photos", a.limitShareWrite(a.uploadPunchFixPhoto))
	mux.HandleFunc("POST /api/share/{token}/punch-items/{id}/fix", a.limitShareWrite(a.reportPunchFix))
}

func (a *api) crewAssignment(w http.ResponseWriter, r *http.Request) (store.ShareLink, store.CrewAssignment, bool) {
	link, assignment, ok := a.crewAssignmentToPay(w, r)
	if ok && assignment.CalledOffAt != nil {
		writeError(w, http.StatusConflict, "called_off", "設計師說這次不用進場了，請重新整理")
		return link, assignment, false
	}
	return link, assignment, ok
}

func (a *api) crewAssignmentToPay(w http.ResponseWriter, r *http.Request) (store.ShareLink, store.CrewAssignment, bool) {
	link, ok := a.resolve(w, r)
	if !ok {
		return link, store.CrewAssignment{}, false
	}
	if link.Kind != store.ShareCrew {
		writeError(w, http.StatusBadRequest, "not_crew", "這個連結不能回報完工")
		return link, store.CrewAssignment{}, false
	}
	assignment, err := a.store.GetCrewAssignment(r.Context(), link.TargetID)
	if err != nil {
		writeStoreError(w, err)
		return link, store.CrewAssignment{}, false
	}
	return link, assignment, true
}

func (a *api) uploadCrewPhoto(w http.ResponseWriter, r *http.Request) {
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
	forHandoff := r.URL.Query().Get("for") == "handoff"
	if forHandoff && assignment.DoneAt != nil {
		writeError(w, http.StatusConflict, "wrong_state", "已回報完工，交接照片請 LINE 設計師")
		return
	}
	a.shareUploads.Lock()
	photo, err := a.store.SaveCrewPhoto(r.Context(), assignment, forHandoff, header.Header.Get("Content-Type"), file)
	a.shareUploads.Unlock()
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]int64{"id": photo.ID})
}

func (a *api) reportCrewDone(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	var input store.CrewDoneInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.ReportCrewDone(r.Context(), assignment.ID, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func (a *api) requestCrewReschedule(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	var input store.CrewRescheduleInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.RequestCrewReschedule(r.Context(), assignment.ID, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func (a *api) reportCrewLeftoverDone(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	var input store.CrewLeftoverInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.ReportCrewLeftoverDone(r.Context(), assignment.ID, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func (a *api) acknowledgeCrewPay(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	var input store.CrewPayAckInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.AcknowledgeCrewPay(r.Context(), assignment.ID, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func (a *api) reportCrewLaborDay(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	var input store.CrewLaborReportInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.ReportCrewLaborDay(r.Context(), assignment.ID, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

type crewChangesSeenRequest struct {
	Seen string `json:"seen"`
}

func (a *api) markCrewChangesSeen(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	var request crewChangesSeenRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	if err := a.store.MarkCrewContentSeen(r.Context(), assignment.ID, request.Seen); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}
