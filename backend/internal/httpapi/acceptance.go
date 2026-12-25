package httpapi

import (
	"context"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerAcceptance(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"POST /api/cases/{id}/acceptance-link":     a.acceptanceLink,
		"POST /api/cases/{id}/acceptance-reminded": a.recordAcceptanceReminder,
		"GET /api/cases/{id}/acceptance":           a.getAcceptanceRecord,
		"POST /api/cases/{id}/acceptance/cancel":   a.cancelAcceptance,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

type acceptanceRecord struct {
	Holds     []store.AcceptanceHold      `json:"holds"`
	Cancelled []store.CancelledAcceptance `json:"cancelled"`
	Token     string                      `json:"token"`
}

func (a *api) acceptanceLink(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	link, err := a.store.AcceptanceLink(r.Context(), id)
	respond(w, http.StatusOK, link, err)
}

func (a *api) recordAcceptanceReminder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	reminder, err := a.store.RecordAcceptanceReminder(r.Context(), id)
	respond(w, http.StatusOK, reminder, err)
}

func (a *api) getAcceptanceRecord(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	record, err := a.acceptanceRecord(r.Context(), id)
	respond(w, http.StatusOK, record, err)
}

func (a *api) acceptanceRecord(ctx context.Context, caseID int64) (acceptanceRecord, error) {
	var record acceptanceRecord
	err := a.store.Together(ctx, readByID(&record.Holds, caseID, a.store.AcceptanceHolds), readByID(&record.Cancelled, caseID, a.store.CancelledAcceptances))
	record.Token = a.store.ActiveShareToken(ctx, store.ShareAcceptance, caseID)
	return record, err
}

func (a *api) cancelAcceptance(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CancelAcceptanceInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.CancelAcceptance(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	record, err := a.acceptanceRecord(r.Context(), id)
	respond(w, http.StatusOK, record, err)
}

func (a *api) shareAcceptanceView(ctx context.Context, c store.Case) (*shareAcceptance, error) {
	view := &shareAcceptance{AcceptedAt: c.AcceptedAt, AcceptedBy: c.AcceptedBy, Signed: c.AcceptanceSigned, CanReport: c.AcceptedAt == nil}
	var left *domain.WorkLeft
	var cancelled []store.CancelledAcceptance
	var reports []store.DefectReport
	reads := []viewRead{readByID(&view.Items, c.ID, a.store.ListPunchItems), readByID(&left, c.ID, a.store.WorkLeft), readByID(&cancelled, c.ID, a.store.CancelledAcceptances), readByID(&reports, c.ID, a.store.ListDefectReports)}
	if view.CanReport {
		reads = append(reads, readByID(&view.Rooms, c.ID, a.store.DefectReportRooms))
	}
	err := a.store.Together(ctx, reads...)
	if err != nil {
		return view, err
	}
	view.Reports = defectReportsForClient(reports)
	for index := range view.Items {
		view.Items[index] = view.Items[index].ForClient()
	}
	if c.AcceptedAt != nil {
		return view, nil
	}
	if left != nil {
		view.Unfinished = stageWorking
		if left.NotStarted {
			view.Unfinished = stageNotStarted
		}
	}
	if len(cancelled) > 0 {
		view.CancelledAt = &cancelled[0].CancelledAt
	}
	return view, nil
}
