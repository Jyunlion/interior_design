package httpapi

import (
	"fmt"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/ical"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareDesignStep struct {
	Name        string `json:"name"`
	DueOn       string `json:"dueOn"`
	ChangedFrom string `json:"changedFrom,omitempty"`
	Done        bool   `json:"done"`
}

type shareDesignDateChange struct {
	StepID int64  `json:"stepId"`
	Name   string `json:"name"`
	From   string `json:"from"`
	DueOn  string `json:"dueOn"`
}

func (a *api) registerDesignSteps(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/design-steps":           a.getDesignSchedule,
		"POST /api/cases/{id}/design-steps":          a.addDesignStep,
		"POST /api/cases/{id}/design-steps/defaults": a.startDesignSteps,
		"POST /api/cases/{id}/design-steps/done":     a.setDesignStepsDone,
		"PUT /api/design-steps/{id}":                 a.updateDesignStep,
		"POST /api/design-steps/{id}/skip":           a.skipDesignStep,
		"DELETE /api/design-steps/{id}":              a.deleteDesignStep,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/design-dates-seen", a.limitShareWrite(a.acknowledgeDesignDates))
}

func (a *api) acknowledgeDesignDates(w http.ResponseWriter, r *http.Request) {
	link, ok := a.progressLinkFor(w, r, anyClientReport, "")
	if !ok {
		return
	}
	var input store.DesignDatesSeenInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.AcknowledgeDesignDates(r.Context(), link.CaseID, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func (a *api) skipDesignStep(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DesignStepSkipInput
	if !decodeJSON(w, r, &input) {
		return
	}
	schedule, err := a.store.SetDesignStepSkipped(r.Context(), id, input)
	respond(w, http.StatusOK, schedule, err)
}

func (a *api) getDesignSchedule(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	schedule, err := a.store.DesignSchedule(r.Context(), id)
	respond(w, http.StatusOK, schedule, err)
}

func (a *api) startDesignSteps(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DesignStepsStartInput
	if !decodeJSON(w, r, &input) {
		return
	}
	schedule, err := a.store.StartDesignSteps(r.Context(), id, input)
	respond(w, http.StatusCreated, schedule, err)
}

func (a *api) addDesignStep(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DesignStepInput
	if !decodeJSON(w, r, &input) {
		return
	}
	schedule, err := a.store.AddDesignStep(r.Context(), id, input)
	respond(w, http.StatusCreated, schedule, err)
}

func (a *api) setDesignStepsDone(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DesignStepsDoneInput
	if !decodeJSON(w, r, &input) {
		return
	}
	schedule, err := a.store.SetDesignStepsDone(r.Context(), id, input)
	respond(w, http.StatusOK, schedule, err)
}

func (a *api) updateDesignStep(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DesignStepUpdateInput
	if !decodeJSON(w, r, &input) {
		return
	}
	schedule, err := a.store.UpdateDesignStep(r.Context(), id, input)
	respond(w, http.StatusOK, schedule, err)
}

func (a *api) deleteDesignStep(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	schedule, err := a.store.DeleteDesignStep(r.Context(), id)
	respond(w, http.StatusOK, schedule, err)
}

func shareDesignSteps(steps []store.DesignStep) []shareDesignStep {
	shared := make([]shareDesignStep, 0, len(steps))
	for _, step := range steps {
		if step.DoneAt != nil {
			shared = append(shared, shareDesignStep{Name: step.Name, DueOn: step.DueOn, Done: true})
			continue
		}
		shared = append(shared, shareDesignStep{Name: step.Name, DueOn: step.DueOn, ChangedFrom: step.ChangedFrom})
	}
	return shared
}

func shareDesignDateChanges(steps []store.DesignStep) []shareDesignDateChange {
	changes := []shareDesignDateChange{}
	for _, step := range steps {
		if step.UnseenChangeFrom != "" {
			changes = append(changes, shareDesignDateChange{StepID: step.ID, Name: step.Name, From: step.UnseenChangeFrom, DueOn: step.DueOn})
		}
	}
	return changes
}

func designStepEvent(step store.DatedDesignStep) ical.Event {
	return ical.Event{
		UID:      fmt.Sprintf("design-step-%d", step.ID),
		Summary:  fmt.Sprintf("設計｜%s（%s）", step.Name, step.CaseName),
		StartsOn: parseDay(step.DueOn),
	}
}
