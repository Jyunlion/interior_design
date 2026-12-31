package httpapi

import (
	"context"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type caseAppointments struct {
	Appointments  []store.Appointment `json:"appointments"`
	ProgressToken string              `json:"progressToken"`
}

type shareAppointment struct {
	ID       int64                   `json:"id"`
	StartsOn string                  `json:"startsOn"`
	StartsAt string                  `json:"startsAt"`
	Title    string                  `json:"title"`
	Place    string                  `json:"place"`
	Note     string                  `json:"note"`
	Agreed   bool                    `json:"agreed"`
	Moving   bool                    `json:"moving,omitempty"`
	Reply    *store.AppointmentReply `json:"reply"`

	Fingerprint string `json:"fingerprint"`

	DaysAway []store.ShareAwayDays `json:"daysAway,omitempty"`
}

func (a *api) registerAppointments(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/appointments":                          a.listAppointmentsBetween,
		"GET /api/cases/{id}/appointments":               a.listAppointments,
		"POST /api/cases/{id}/appointments":              a.createAppointment,
		"PUT /api/appointments/{id}":                     a.updateAppointment,
		"DELETE /api/appointments/{id}":                  a.deleteAppointment,
		"POST /api/appointments/{id}/sent":               a.changeAppointment((*store.Store).RecordAppointmentSent),
		"DELETE /api/appointments/{id}/sent":             a.changeAppointment((*store.Store).TakeBackAppointmentSent),
		"POST /api/appointments/{id}/reschedule/accept":  a.resolveAppointmentReschedule(true),
		"POST /api/appointments/{id}/reschedule/dismiss": a.resolveAppointmentReschedule(false),
		"GET /api/day-reminders":                         a.dayReminders,
		"GET /api/day-wrap-up":                           a.dayWrapUp,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/appointments/{id}/reply", a.limitShareWrite(a.replyAppointment))
}

func (a *api) replyAppointment(w http.ResponseWriter, r *http.Request) {
	link, ok := a.progressLinkFor(w, r, anyClientReport, "")
	if !ok {
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.AppointmentReplyInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.ReplyAppointment(r.Context(), link.CaseID, id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func (a *api) changeAppointment(change func(*store.Store, context.Context, int64) (store.Appointment, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		appointment, err := change(a.store, r.Context(), id)
		respond(w, http.StatusOK, appointment, err)
	}
}

func (a *api) resolveAppointmentReschedule(accept bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		var seen *store.AppointmentWish
		if r.ContentLength != 0 && !decodeJSON(w, r, &seen) {
			return
		}
		appointment, err := a.store.ResolveAppointmentReschedule(r.Context(), id, accept, seen)
		respond(w, http.StatusOK, appointment, err)
	}
}

func (a *api) listAppointmentsBetween(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	appointments, err := a.store.ListVisitsBetween(r.Context(), query.Get("from"), query.Get("to"))
	respond(w, http.StatusOK, appointments, err)
}

func (a *api) listAppointments(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	appointments, err := a.store.ListAppointments(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	token := a.store.ActiveShareToken(r.Context(), store.ShareProgress, id)
	writeJSON(w, http.StatusOK, caseAppointments{Appointments: appointments, ProgressToken: token})
}

func (a *api) createAppointment(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.AppointmentInput
	if !decodeJSON(w, r, &input) {
		return
	}
	appointment, err := a.store.CreateAppointment(r.Context(), id, input)
	respond(w, http.StatusCreated, appointment, err)
}

func (a *api) updateAppointment(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.AppointmentInput
	if !decodeJSON(w, r, &input) {
		return
	}
	appointment, err := a.store.UpdateAppointment(r.Context(), id, input)
	respond(w, http.StatusOK, appointment, err)
}

func (a *api) deleteAppointment(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteAppointment(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func shareAppointments(appointments []store.Appointment, daysAway []store.ShareAwayDays) []shareAppointment {
	shared := make([]shareAppointment, len(appointments))
	for i, appointment := range appointments {
		shared[i] = shareAppointment{ID: appointment.ID, StartsOn: appointment.StartsOn, StartsAt: appointment.StartsAt, Title: appointment.Title,
			Place: appointment.Place, Note: appointment.Note, Agreed: appointment.Agreed, Moving: appointment.Moving, Reply: appointment.Reply, Fingerprint: appointment.Fingerprint(), DaysAway: daysAway}
	}
	return shared
}
