package httpapi

import (
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareWorkOrderTerms struct {
	Total         int64                   `json:"total"`
	Mode          domain.CrewPriceMode    `json:"mode"`
	Lines         []shareWorkOrderLine    `json:"lines"`
	WithMaterials bool                    `json:"withMaterials"`
	StartsOn      string                  `json:"startsOn"`
	EndsOn        string                  `json:"endsOn"`
	Payment       domain.WorkOrderPayment `json:"payment"`
	PayStages     []domain.WorkOrderStage `json:"payStages,omitempty"`
	PaymentNote   string                  `json:"paymentNote"`
	Note          string                  `json:"note"`
	ConfirmedAt   *time.Time              `json:"confirmedAt"`
	ConfirmedBy   string                  `json:"confirmedBy"`
}

type shareWorkOrderLine struct {
	Name          string `json:"name"`
	Space         string `json:"space"`
	Unit          string `json:"unit"`
	QuantityMilli int64  `json:"quantityMilli"`
	UnitPrice     int64  `json:"unitPrice"`
}

type shareWorkOrder struct {
	ID         int64                `json:"id"`
	Extra      bool                 `json:"extra"`
	Version    int                  `json:"version"`
	Objection  string               `json:"objection"`
	ObjectedBy string               `json:"objectedBy"`
	ObjectedAt *time.Time           `json:"objectedAt"`
	Before     *shareWorkOrderTerms `json:"before,omitempty"`
	Asked      *shareWorkOrderAsk   `json:"asked,omitempty"`
	shareWorkOrderTerms
}

type shareWorkOrderAsk struct {
	Objection  string              `json:"objection"`
	ObjectedBy string              `json:"objectedBy"`
	ObjectedAt time.Time           `json:"objectedAt"`
	Before     shareWorkOrderTerms `json:"before"`
}

func workOrderTermsForCrew(terms domain.WorkOrderTerms) shareWorkOrderTerms {
	lines := make([]shareWorkOrderLine, len(terms.Lines))
	for i, line := range terms.Lines {
		lines[i] = shareWorkOrderLine{Name: line.Name, Space: line.Space, Unit: line.Unit, QuantityMilli: line.QuantityMilli, UnitPrice: line.UnitPrice}
	}
	return shareWorkOrderTerms{Total: terms.Total(), Mode: terms.Mode, Lines: lines, WithMaterials: terms.WithMaterials, StartsOn: terms.StartsOn, EndsOn: terms.EndsOn,
		Payment: terms.Payment, PayStages: terms.PayStages, PaymentNote: terms.PaymentNote, Note: terms.Note}
}

func workOrderForCrew(order store.CrewWorkOrder) shareWorkOrderTerms {
	terms := workOrderTermsForCrew(order.WorkOrderTerms)
	terms.ConfirmedAt, terms.ConfirmedBy = order.ConfirmedAt, order.ConfirmedBy
	return terms
}

func shareWorkOrders(assignment store.CrewAssignment) []shareWorkOrder {
	shared := []shareWorkOrder{}
	for _, order := range assignment.CurrentWorkOrders() {
		entry := shareWorkOrder{ID: order.ID, Extra: order.Series > 0, Version: order.Version, Objection: order.Objection, ObjectedBy: order.ObjectedBy, ObjectedAt: order.ObjectedAt,
			shareWorkOrderTerms: workOrderForCrew(order)}
		if before := assignment.AgreedWorkOrderBefore(order); before != nil && order.ConfirmedAt == nil {
			terms := workOrderForCrew(*before)
			entry.Before = &terms
		}
		if order.Asked != nil && order.ConfirmedAt == nil {
			entry.Asked = &shareWorkOrderAsk{Objection: order.Asked.Objection, ObjectedBy: order.Asked.ObjectedBy, ObjectedAt: order.Asked.ObjectedAt, Before: workOrderTermsForCrew(order.Asked.Before)}
		}
		shared = append(shared, entry)
	}
	return shared
}

func (a *api) crewWorkOrderDraft(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	draft, err := a.store.CrewWorkOrderDraft(r.Context(), id)
	respond(w, http.StatusOK, draft, err)
}

func (a *api) saveCrewWorkOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewWorkOrderInput
	if !decodeJSON(w, r, &input) {
		return
	}
	assignment, err := a.store.SaveCrewWorkOrder(r.Context(), id, input)
	respond(w, http.StatusOK, assignment, err)
}

func (a *api) skipCrewWorkOrderExtras(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewWorkOrderSkipInput
	if !decodeJSON(w, r, &input) {
		return
	}
	assignment, err := a.store.SkipWorkOrderExtras(r.Context(), id, input)
	respond(w, http.StatusOK, assignment, err)
}

func (a *api) withdrawCrewWorkOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	orderID, ok := pathID(w, r, "orderId")
	if !ok {
		return
	}
	assignment, err := a.store.WithdrawCrewWorkOrder(r.Context(), id, orderID)
	respond(w, http.StatusOK, assignment, err)
}

type workOrderConfirmRequest struct {
	Name string `json:"name"`
}

func (a *api) confirmCrewWorkOrder(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	orderID, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var request workOrderConfirmRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	if _, err := a.store.ConfirmCrewWorkOrder(r.Context(), assignment.ID, orderID, request.Name); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func (a *api) objectToCrewWorkOrder(w http.ResponseWriter, r *http.Request) {
	link, assignment, ok := a.crewAssignment(w, r)
	if !ok {
		return
	}
	orderID, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CrewWorkOrderObjectionInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.ObjectToCrewWorkOrder(r.Context(), assignment.ID, orderID, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}
