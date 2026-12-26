package httpapi

import (
	"net/http"
	"strconv"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerPlanPins(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/plan-spots":              a.listPlanSpots,
		"GET /api/cases/{id}/drawings/{groupId}/plan": a.getDrawingPlan,
		"PUT /api/documents/{id}/plan-image":          a.savePlanImage,
		"POST /api/documents/{id}/pins":               a.addPlanPin,
		"POST /api/documents/{id}/pins-checked":       a.markPlanPinsChecked,
		"POST /api/documents/{id}/pins-finished":      a.finishPlacingPins,
		"GET /api/documents/{id}/earlier-pins":        a.getEarlierPins,
		"PUT /api/plan-pins/{id}":                     a.changePlanPin,
		"DELETE /api/plan-pins/{id}":                  a.deletePlanPin,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listPlanSpots(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	spots, err := a.store.PlanSpots(r.Context(), id)
	respond(w, http.StatusOK, spots, err)
}

func (a *api) getDrawingPlan(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	groupID, ok := pathID(w, r, "groupId")
	if !ok {
		return
	}
	plan, err := a.store.DrawingPlan(r.Context(), id, groupID)
	respond(w, http.StatusOK, plan, err)
}

func (a *api) getEarlierPins(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	pins, err := a.store.EarlierPins(r.Context(), id)
	respond(w, http.StatusOK, pins, err)
}

func (a *api) savePlanImage(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, store.MaxPhotoBytes+(1<<20))
	file, header, err := r.FormFile("file")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "請選擇圖片（JPG、PNG 或 WebP，15 MB 以內）")
		return
	}
	defer func() { _ = file.Close() }()
	page, _ := strconv.Atoi(r.FormValue("page"))
	pages, _ := strconv.Atoi(r.FormValue("pages"))
	input := store.PlanImageInput{Page: page, Pages: pages, OnlyMissing: r.FormValue("onlyMissing") == "true", ContentType: header.Header.Get("Content-Type")}
	plan, err := a.store.SavePlanImage(r.Context(), id, input, file)
	respond(w, http.StatusOK, plan, err)
}

func (a *api) addPlanPin(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.PlanPinInput
	if !decodeJSON(w, r, &input) {
		return
	}
	plan, err := a.store.AddPlanPin(r.Context(), id, input)
	respond(w, http.StatusCreated, plan, err)
}

func (a *api) markPlanPinsChecked(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	plan, err := a.store.MarkPlanPinsChecked(r.Context(), id)
	respond(w, http.StatusOK, plan, err)
}

func (a *api) finishPlacingPins(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.FinishPlacingPins(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) changePlanPin(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.PlanPinChangeInput
	if !decodeJSON(w, r, &input) {
		return
	}
	plan, err := a.store.ChangePlanPin(r.Context(), id, input)
	respond(w, http.StatusOK, plan, err)
}

func (a *api) deletePlanPin(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	plan, err := a.store.DeletePlanPin(r.Context(), id)
	respond(w, http.StatusOK, plan, err)
}

func crewPlans(assignment store.CrewAssignment, drawings []store.CaseDocument, pins []store.PlanPin, crew shareCrew) []store.SharedPlan {
	content := store.CrewPlanContent{Trade: assignment.Trade, Drawings: drawings, Pins: pins, Outlets: crew.Outlets, Cabinets: crew.Cabinets}
	content.Selections = crewPlanSelections(crew.Selections)
	for _, punch := range crew.PunchItems {
		content.Punch = append(content.Punch, store.CrewPlanPunch{ID: punch.ID, Location: punch.Location, Description: punch.Description})
	}
	return store.CrewPlans(content)
}

func crewPlanSelections(selections []shareCrewSelection) []store.CrewPlanSelection {
	shown := make([]store.CrewPlanSelection, len(selections))
	for i, selection := range selections {
		shown[i] = store.CrewPlanSelection{Location: selection.Location, Item: selection.Item, Spec: selection.Spec, Settled: !selection.Waiting && !selection.PriceUnsigned, Changing: selection.Changing}
	}
	return shown
}
