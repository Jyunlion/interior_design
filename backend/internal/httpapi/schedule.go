package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerSchedule(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/schedule":                               a.listSchedule,
		"GET /api/schedule/sites":                         a.listScheduleSites,
		"GET /api/crews":                                  a.listCrews,
		"GET /api/cases/{id}/crew-last-pay":               a.crewLastPay,
		"GET /api/cases/{id}/schedule":                    a.listCaseSchedule,
		"POST /api/cases/{id}/schedule":                   a.createCrewAssignment,
		"PUT /api/schedule/{id}":                          a.updateCrewAssignment,
		"PUT /api/schedule/{id}/agreed-pay":               a.setCrewAgreedPay,
		"POST /api/schedule/{id}/pay-skipped":             a.skipCrewPay,
		"PUT /api/schedule/{id}/phone-confirmation":       a.setPhoneConfirmation,
		"DELETE /api/schedule/{id}":                       a.deleteCrewAssignment,
		"GET /api/schedule/{id}/work-order-draft":         a.crewWorkOrderDraft,
		"POST /api/schedule/{id}/work-orders":             a.saveCrewWorkOrder,
		"POST /api/schedule/{id}/work-orders/skip":        a.skipCrewWorkOrderExtras,
		"DELETE /api/schedule/{id}/work-orders/{orderId}": a.withdrawCrewWorkOrder,
		"PUT /api/schedule/{id}/labor-days/{date}":        a.setCrewLaborDay,
		"DELETE /api/schedule/{id}/labor-days/{date}":     a.deleteCrewLaborDay,
		"POST /api/schedule/{id}/link":                    a.crewAssignmentLink,
		"GET /api/schedule/{id}/shift":                    a.previewCrewShift,
		"POST /api/schedule/{id}/shift":                   a.shiftCrewVisits,
		"POST /api/cases/{id}/shift-undo":                 a.undoCrewShift,
		"GET /api/crew-week":                              a.crewWeek,
		"POST /api/crew-week/links":                       a.ensureCrewWeekLinks,
		"POST /api/crew-dates-told":                       a.recordCrewDatesTold,
		"POST /api/crew-dates-told/undo":                  a.forgetCrewDatesTold,
		"GET /api/shift-notices":                          a.listShiftNotices,
		"GET /api/cases/{id}/shift-notices":               a.listCaseShiftNotices,
		"POST /api/cases/{id}/shift-notice":               a.updateShiftNotice,
		"GET /api/cases/{id}/schedule-draft":              a.scheduleDraft,
		"POST /api/cases/{id}/schedule-draft":             a.createScheduleDraft,
		"DELETE /api/cases/{id}/schedule-draft/{key}":     a.deleteScheduleDraft,
		"POST /api/schedule/{id}/reschedule/accept":       a.resolveCrewReschedule(true),
		"POST /api/schedule/{id}/reschedule/dismiss":      a.resolveCrewReschedule(false),
		"POST /api/schedule/{id}/unfinished/resolve":      a.resolveCrewUnfinished,
		"PUT /api/schedule/{id}/handoff-hidden":           a.setCrewHandoffHidden,
		"PUT /api/schedule/{id}/done-confirmed":           a.setCrewDoneConfirmed,
		"PUT /api/schedule/{id}/crew-memo":                a.setCrewMemo,
		"POST /api/schedule/{id}/rework":                  a.requestCrewRework,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listSchedule(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	assignments, err := a.store.ListScheduleBetween(r.Context(), query.Get("from"), query.Get("to"))
	if err != nil {
		writeStoreError(w, err)
		return
	}
	entries, err := a.withCrewInsurance(r.Context(), assignments)
	respond(w, http.StatusOK, entries, err)
}

func (a *api) listScheduleSites(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	sites, err := a.store.ListScheduleSites(r.Context(), query.Get("from"), query.Get("to"))
	respond(w, http.StatusOK, sites, err)
}

func (a *api) listCaseSchedule(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var assignments []store.CrewAssignment
	var insurance map[int64]store.CrewAssignmentInsurance
	var drawings []store.CrewDrawingStatus
	err := a.store.TogetherWithMain(r.Context(),
		readByID(&assignments, id, a.store.ListCaseSchedule),
		readByID(&insurance, id, a.store.CrewInsuranceOfCase),
		readByID(&drawings, id, a.store.CrewDrawingStatuses))
	if err != nil {
		writeStoreError(w, err)
		return
	}
	respond(w, http.StatusOK, withDrawingUpdates(withNextTrades(assignments, insurance), drawings), err)
}

type caseCrewAssignment struct {
	store.CrewAssignment
	NextTrade *nextTradeNotice               `json:"nextTrade"`
	Insurance *store.CrewAssignmentInsurance `json:"insurance,omitempty"`

	DrawingUpdates []store.CrewDrawingStatus `json:"drawingUpdates,omitempty"`
}

func withDrawingUpdates(entries []caseCrewAssignment, drawings []store.CrewDrawingStatus) []caseCrewAssignment {
	for i := range entries {
		for _, drawing := range drawings {
			if drawing.AssignmentID == entries[i].ID && drawing.State == store.DrawingWaiting {
				entries[i].DrawingUpdates = append(entries[i].DrawingUpdates, drawing)
			}
		}
	}
	return entries
}

func withNextTrades(assignments []store.CrewAssignment, insurance map[int64]store.CrewAssignmentInsurance) []caseCrewAssignment {
	entries := make([]caseCrewAssignment, len(assignments))
	for i, assignment := range assignments {
		entries[i] = caseCrewAssignment{CrewAssignment: assignment, NextTrade: nextTrade(assignment, assignments), Insurance: insuranceFor(insurance, assignment.ID)}
	}
	return entries
}

func (a *api) createCrewAssignment(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewAssignmentInput
	if !decodeJSON(w, r, &input) {
		return
	}
	assignment, err := a.store.CreateCrewAssignment(r.Context(), id, input)
	respond(w, http.StatusCreated, assignment, err)
}

func (a *api) updateCrewAssignment(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewAssignmentInput
	if !decodeJSON(w, r, &input) {
		return
	}
	assignment, undoKey, err := a.store.UpdateCrewAssignment(r.Context(), id, input)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, crewVisitSaved{crewAgreedPaySaved: crewAgreedPaySaved{CrewAssignment: assignment, ShareToken: a.store.ActiveShareToken(r.Context(), store.ShareCrew, id)}, UndoKey: undoKey})
}

func (a *api) setPhoneConfirmation(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.PhoneConfirmationInput
	if !decodeJSON(w, r, &input) {
		return
	}
	assignment, err := a.store.SetPhoneConfirmation(r.Context(), id, input)
	respond(w, http.StatusOK, assignment, err)
}

func (a *api) setCrewAgreedPay(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewAgreedPayInput
	if !decodeJSON(w, r, &input) {
		return
	}
	assignment, err := a.store.SetCrewAgreedPay(r.Context(), id, input)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, crewAgreedPaySaved{CrewAssignment: assignment, ShareToken: a.store.ActiveShareToken(r.Context(), store.ShareCrew, id)})
}

func (a *api) skipCrewPay(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	assignment, err := a.store.SkipCrewPay(r.Context(), id)
	respond(w, http.StatusOK, assignment, err)
}

type crewAgreedPaySaved struct {
	store.CrewAssignment
	ShareToken string `json:"shareToken"`
}

type crewVisitSaved struct {
	crewAgreedPaySaved
	UndoKey string `json:"undoKey,omitempty"`
}

func (a *api) deleteCrewAssignment(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteCrewAssignment(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) listCrews(w http.ResponseWriter, r *http.Request) {
	crews, err := a.store.ListCrews(r.Context())
	respond(w, http.StatusOK, crews, err)
}

func (a *api) crewLastPay(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	query := r.URL.Query()
	last, err := a.store.LastCrewAgreedPay(r.Context(), id, query.Get("crewName"), query.Get("trade"))
	respond(w, http.StatusOK, crewLastPayResponse{Last: last}, err)
}

type crewLastPayResponse struct {
	Last *store.CrewLastPay `json:"last"`
}

func (a *api) crewAssignmentLink(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	assignment, err := a.store.GetCrewAssignment(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	token, err := a.store.EnsureShareLink(r.Context(), assignment.CaseID, store.ShareCrew, assignment.ID)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	work, err := a.store.CrewWorkForTrade(r.Context(), assignment.CaseID, assignment.Trade)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	selections, err := a.store.CrewSelectionCount(r.Context(), assignment.CaseID, assignment.Trade)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	drawings, err := a.store.CrewDrawingNames(r.Context(), assignment.CaseID, assignment.Trade)
	respond(w, http.StatusOK, crewLinkResponse{Token: token, CoverHolds: assignment.CoverHolds, Selections: selections, CrewDrawingNames: drawings, Work: crewMessageWork{HasConfirmedQuote: work.HasConfirmedQuote, Items: store.CrewMessageItems(assignment.MarkExtraPay(work.Items))}}, err)
}

type crewLinkResponse struct {
	Token      string                   `json:"token"`
	Work       crewMessageWork          `json:"work"`
	Selections store.CrewSelectionCount `json:"selections"`
	CoverHolds []store.CoverHold        `json:"coverHolds,omitempty"`

	store.CrewDrawingNames
}

type crewMessageWork struct {
	HasConfirmedQuote bool                    `json:"hasConfirmedQuote"`
	Items             []store.CrewMessageItem `json:"items"`
}

func (a *api) resolveCrewReschedule(accept bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "id")
		if !ok {
			return
		}
		var seen *store.CrewDates
		if r.ContentLength != 0 && !decodeJSON(w, r, &seen) {
			return
		}
		assignment, err := a.store.ResolveCrewReschedule(r.Context(), id, accept, seen)
		respond(w, http.StatusOK, assignment, err)
	}
}

func (a *api) resolveCrewUnfinished(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewUnfinishedResolveInput
	if !decodeJSON(w, r, &input) {
		return
	}
	assignment, err := a.store.ResolveCrewUnfinished(r.Context(), id, input)
	respond(w, http.StatusOK, assignment, err)
}

func (a *api) setCrewLaborDay(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewLaborDayInput
	if !decodeJSON(w, r, &input) {
		return
	}
	assignment, err := a.store.SetCrewLaborDay(r.Context(), id, r.PathValue("date"), input)
	respond(w, http.StatusOK, assignment, err)
}

func (a *api) deleteCrewLaborDay(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	assignment, err := a.store.DeleteCrewLaborDay(r.Context(), id, r.PathValue("date"))
	respond(w, http.StatusOK, assignment, err)
}
