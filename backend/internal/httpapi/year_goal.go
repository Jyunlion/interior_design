package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) yearGoal(w http.ResponseWriter, r *http.Request) {
	year, err := a.store.YearGoal(r.Context())
	respond(w, http.StatusOK, year, err)
}

func (a *api) saveYearGoal(w http.ResponseWriter, r *http.Request) {
	var input store.YearGoalInput
	if !decodeJSON(w, r, &input) {
		return
	}
	year, err := a.store.SaveYearGoal(r.Context(), input)
	respond(w, http.StatusOK, year, err)
}
