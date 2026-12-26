package httpapi

import "net/http"

func (a *api) dayReminders(w http.ResponseWriter, r *http.Request) {
	reminders, err := a.store.DayReminders(r.Context(), r.URL.Query().Get("day"))
	respond(w, http.StatusOK, reminders, err)
}

func (a *api) dayWrapUp(w http.ResponseWriter, r *http.Request) {
	wrapUp, err := a.store.DayWrapUp(r.Context())
	respond(w, http.StatusOK, wrapUp, err)
}
