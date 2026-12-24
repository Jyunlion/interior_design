package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerMeetings(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/meetings":     a.listMeetings,
		"POST /api/cases/{id}/meetings":    a.createMeeting,
		"PUT /api/meetings/{id}":           a.updateMeeting,
		"DELETE /api/meetings/{id}":        a.deleteMeeting,
		"POST /api/meetings/{id}/send":     a.sendMeeting,
		"POST /api/meetings/{id}/reminded": a.recordMeetingReminder,

		"GET /api/cases/{id}/meeting-agenda":           listAction(a.store.CaseMeetingAgenda),
		"POST /api/cases/{id}/meeting-agenda/lines":    listInput(a.store.AddAgendaLine),
		"PUT /api/cases/{id}/meeting-agenda/lines":     listInput(a.store.SaveAgendaLine),
		"PUT /api/cases/{id}/meeting-agenda/picks":     listInput(a.store.PickAgendaLines),
		"POST /api/cases/{id}/meeting-agenda/meetings": a.createMeetingFromAgenda,

		"POST /api/cases/{id}/meeting-agenda/start": listAction(a.store.StartMeeting),

		"GET /api/cases/{id}/first-meeting":         listAction(a.store.CaseFirstMeeting),
		"PUT /api/cases/{id}/first-meeting/answers": listInput(a.store.SaveFirstMeetingAnswer),
		"POST /api/cases/{id}/first-meeting/apply":  listInput(a.store.ApplyFirstMeeting),
		"POST /api/cases/{id}/first-meeting/photos": listInput(a.store.SaveFirstMeetingPhotos),
		"POST /api/first-meeting-questions":         a.addFirstMeetingQuestion,
		"PUT /api/first-meeting-questions/{id}":     listInput(a.store.RetireFirstMeetingQuestion),
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) createMeetingFromAgenda(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.AgendaMinutesInput
	if r.ContentLength != 0 && !decodeJSON(w, r, &input) {
		return
	}
	note, err := a.store.CreateMeetingFromAgenda(r.Context(), id, input)
	respond(w, http.StatusOK, note, err)
}

func (a *api) addFirstMeetingQuestion(w http.ResponseWriter, r *http.Request) {
	var input store.FirstMeetingQuestionInput
	if !decodeJSON(w, r, &input) {
		return
	}
	question, err := a.store.AddFirstMeetingQuestion(r.Context(), input)
	respond(w, http.StatusOK, question, err)
}

func (a *api) listMeetings(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	notes, err := a.store.ListMeetings(r.Context(), id)
	respond(w, http.StatusOK, notes, err)
}

func (a *api) createMeeting(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.MeetingInput
	if !decodeJSON(w, r, &input) {
		return
	}
	note, err := a.store.CreateMeeting(r.Context(), id, input)
	respond(w, http.StatusCreated, note, err)
}

func (a *api) updateMeeting(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.MeetingInput
	if !decodeJSON(w, r, &input) {
		return
	}
	note, err := a.store.UpdateMeeting(r.Context(), id, input)
	respond(w, http.StatusOK, note, err)
}

func (a *api) deleteMeeting(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteMeeting(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) sendMeeting(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	note, err := a.store.SendMeeting(r.Context(), id)
	respond(w, http.StatusOK, note, err)
}

func (a *api) recordMeetingReminder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	note, err := a.store.RecordMeetingReminder(r.Context(), id)
	respond(w, http.StatusOK, note, err)
}
