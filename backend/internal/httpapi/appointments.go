package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type caseAppointments struct {
	Appointments  []store.Appointment `json:"appointments"`
	ProgressToken string              `json:"progressToken"`
}

type shareAppointment struct {
	StartsOn string `json:"startsOn"`
	StartsAt string `json:"startsAt"`
	Title    string `json:"title"`
	Place    string `json:"place"`
	Note     string `json:"note"`
}

func (a *api) registerAppointments(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/appointments":             a.listAppointmentsBetween,
		"GET /api/day-reminders":            a.dayReminders,
		"GET /api/cases/{id}/appointments":  a.listAppointments,
		"POST /api/cases/{id}/appointments": a.createAppointment,
		"PUT /api/appointments/{id}":        a.updateAppointment,
		"DELETE /api/appointments/{id}":     a.deleteAppointment,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listAppointmentsBetween(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	appointments, err := a.store.ListAppointmentsBetween(r.Context(), query.Get("from"), query.Get("to"))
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

func shareAppointments(appointments []store.Appointment) []shareAppointment {
	shared := make([]shareAppointment, len(appointments))
	for i, appointment := range appointments {
		shared[i] = shareAppointment{StartsOn: appointment.StartsOn, StartsAt: appointment.StartsAt, Title: appointment.Title, Place: appointment.Place, Note: appointment.Note}
	}
	return shared
}
