package httpapi

import (
	"net/http"
	"strconv"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerSelections(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/selections":           a.listSelections,
		"POST /api/cases/{id}/selections":          a.createSelection,
		"PUT /api/selections/{id}":                 a.updateSelection,
		"PUT /api/selections/{id}/trade":           a.setSelectionTrade,
		"DELETE /api/selections/{id}":              a.deleteSelection,
		"POST /api/selections/{id}/in-person":      listInput(a.store.ChooseSelectionInPerson),
		"PUT /api/selections/{id}/seen":            listInput(a.store.SetSelectionSeen),
		"POST /api/selections/{id}/asked":          a.recordSelectionAsked,
		"POST /api/cases/{id}/selections-asked":    a.recordSelectionsAsked,
		"GET /api/selections/{id}/swap":            a.selectionSwap,
		"POST /api/cases/{id}/selections-link":     a.selectionsLink,
		"POST /api/cases/{id}/selections-reminded": a.recordSelectionsReminder,

		"GET /api/cases/{id}/showroom-trip": listAction(a.store.Showroom),
		"PUT /api/cases/{id}/showroom-trip": listInput(a.store.PlanShowroomTrip),

		"GET /api/cases/{id}/selection-decision":   a.previewSelectionDecision,
		"GET /api/cases/{id}/selection-take-backs": a.listSelectionTakeBacks,
		"GET /api/cases/{id}/family-opinions":      a.listFamilyOpinions,

		"POST /api/cases/{id}/selection-change-order": a.createSelectionChangeOrder,
		"PUT /api/cases/{id}/selection-price-settled": a.setSelectionPricesSettled,

		"GET /api/cases/{id}/selection-orders":        a.listSelectionOrders,
		"POST /api/cases/{id}/selection-orders":       a.createSelectionOrders,
		"PUT /api/cases/{id}/selection-crew-supplied": a.setSelectionsCrewSupplied,
		"PUT /api/selections/{id}/lead-days":          a.setSelectionLeadDays,
		"PUT /api/selections/{id}/decide-by":          a.setSelectionDecideBy,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) selectionSwap(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	swap, err := a.store.SelectionSwap(r.Context(), id)
	respond(w, http.StatusOK, swap, err)
}

func (a *api) recordSelectionAsked(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.RecordSelectionAsked(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) recordSelectionsAsked(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.SelectionsAskedInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.RecordSelectionsAsked(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) selectionsLink(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if _, err := a.store.GetCase(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	token, err := a.store.EnsureShareLink(r.Context(), id, store.ShareSelections, id)
	respond(w, http.StatusOK, shareLinkResponse{Token: token}, err)
}

func (a *api) listSelections(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	selections, err := a.store.ListSelections(r.Context(), id)
	if err == nil {
		selections, err = a.store.WithInPersonUndo(r.Context(), id, selections)
	}
	respond(w, http.StatusOK, selections, err)
}

func (a *api) createSelection(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.NewSelectionInput
	if !decodeJSON(w, r, &input) {
		return
	}
	selection, err := a.store.CreateSelection(r.Context(), id, input)
	respond(w, http.StatusCreated, selection, err)
}

func (a *api) updateSelection(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.SelectionInput
	if !decodeJSON(w, r, &input) {
		return
	}
	selection, err := a.store.UpdateSelection(r.Context(), id, input)
	respond(w, http.StatusOK, selection, err)
}

func (a *api) setSelectionTrade(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.SelectionTradeInput
	if !decodeJSON(w, r, &input) {
		return
	}
	selection, err := a.store.SetSelectionTrade(r.Context(), id, input)
	respond(w, http.StatusOK, selection, err)
}

func (a *api) deleteSelection(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteSelection(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) recordSelectionsReminder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	reminder, err := a.store.RecordSelectionsReminder(r.Context(), id)
	respond(w, http.StatusOK, reminder, err)
}

func (a *api) createSelectionChangeOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.SelectionChangeOrderInput
	if !decodeJSON(w, r, &input) {
		return
	}
	order, err := a.store.CreateSelectionChangeOrder(r.Context(), id, input)
	respond(w, http.StatusOK, order, err)
}

func (a *api) setSelectionPricesSettled(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.SelectionPriceSettledInput
	if !decodeJSON(w, r, &input) {
		return
	}
	selections, err := a.store.SetSelectionPricesSettled(r.Context(), id, input)
	respond(w, http.StatusOK, selections, err)
}

func (a *api) listSelectionTakeBacks(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	takeBacks, err := a.store.ListSelectionTakeBacks(r.Context(), id)
	respond(w, http.StatusOK, takeBacks, err)
}

func (a *api) takeBackShareSelection(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.SelectionTakeBackInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if link.Kind != store.ShareSelections {
		writeError(w, http.StatusBadRequest, "not_selections", "這個連結不是選材確認單")
		return
	}
	if err := a.store.TakeBackSelection(r.Context(), link.CaseID, id, requester(r, input.Name)); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func (a *api) previewSelectionDecision(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	asked := r.URL.Query()
	query := store.SelectionDecisionQuery{Location: asked.Get("location"), Item: asked.Get("item"), Spec: asked.Get("spec"), Trade: asked.Get("trade")}
	if raw := asked.Get("leadDays"); raw != "" {
		days, err := strconv.Atoi(raw)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid_lead_days", "交期要是整數天")
			return
		}
		query.LeadDays = &days
	}
	decision, err := a.store.PreviewSelectionDecision(r.Context(), id, query)
	respond(w, http.StatusOK, decision, err)
}

func (a *api) setSelectionDecideBy(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.SelectionDecideByInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.SetSelectionDecideBy(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
