package httpapi

import (
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) previewCrewShift(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	query := r.URL.Query()
	picked, ok := pickedVisits(query)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid", "資料格式錯誤")
		return
	}
	shift := store.CrewShiftQuery{StartsOn: query.Get("startsOn"), EndsOn: query.Get("endsOn"), CrewName: query.Get("crewName"), Picked: picked}
	if query.Has("sundayWork") {
		sundayWork := query.Get("sundayWork") == "true"
		shift.SundayWork = &sundayWork
	}
	plan, err := a.store.PreviewCrewShift(r.Context(), id, shift)
	respond(w, http.StatusOK, plan, err)
}

func pickedVisits(query url.Values) (*[]int64, bool) {
	if !query.Has("picked") {
		return nil, true
	}
	ids := []int64{}
	for text := range strings.SplitSeq(query.Get("picked"), ",") {
		if text == "" {
			continue
		}
		id, err := strconv.ParseInt(text, 10, 64)
		if err != nil {
			return nil, false
		}
		ids = append(ids, id)
	}
	return &ids, true
}

func (a *api) shiftCrewVisits(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewShiftInput
	if !decodeJSON(w, r, &input) {
		return
	}
	result, err := a.store.ShiftCrewVisits(r.Context(), id, input)
	respond(w, http.StatusOK, result, err)
}

func (a *api) undoCrewShift(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewShiftUndoInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.UndoCrewShift(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) listShiftNotices(w http.ResponseWriter, r *http.Request) {
	notices, err := a.store.ShiftNotices(r.Context())
	respond(w, http.StatusOK, notices, err)
}

func (a *api) listCaseShiftNotices(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	notices, err := a.store.CaseShiftNotices(r.Context(), id)
	respond(w, http.StatusOK, notices, err)
}

func (a *api) updateShiftNotice(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ShiftNoticeInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.UpdateShiftNotice(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
