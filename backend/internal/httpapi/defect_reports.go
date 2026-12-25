package httpapi

import (
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareDefectReport struct {
	ID          int64                    `json:"id"`
	Location    string                   `json:"location"`
	Description string                   `json:"description"`
	Status      store.DefectReportStatus `json:"status"`
	Reply       string                   `json:"reply,omitempty"`
	CreatedAt   time.Time                `json:"createdAt"`
	PhotoIDs    []int64                  `json:"photoIds"`
	Mark        *store.PunchMark         `json:"mark,omitempty"`
}

func (a *api) registerDefectReports(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/defect-reports":         a.listDefectReports,
		"POST /api/cases/{id}/defect-reports/accept": a.acceptDefectReports,
		"POST /api/cases/{id}/defect-reports/told":   a.recordDefectAnswersTold,
		"POST /api/defect-reports/{id}/decline":      a.declineDefectReport,
		"POST /api/defect-reports/{id}/reopen":       a.reopenDefectReport,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/defect-reports", a.limitShareWrite(a.reportDefect))
	mux.HandleFunc("POST /api/share/{token}/defect-reports/{id}/withdraw", a.limitShareWrite(a.withdrawDefectReport))
}

func defectReportsForClient(reports []store.DefectReport) []shareDefectReport {
	shared := []shareDefectReport{}
	for _, report := range reports {
		if report.Status == store.DefectReportAccepted {
			continue
		}
		shared = append(shared, shareDefectReport{ID: report.ID, Location: report.Location, Description: report.Description, Status: report.Status,
			Reply: report.Reply, CreatedAt: report.CreatedAt, PhotoIDs: report.PhotoIDs, Mark: report.Mark})
	}
	return shared
}

func (a *api) listDefectReports(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	reports, err := a.store.ListDefectReports(r.Context(), id)
	respond(w, http.StatusOK, reports, err)
}

func (a *api) acceptDefectReports(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DefectAcceptancesInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.AcceptDefectReports(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	reports, err := a.store.ListDefectReports(r.Context(), id)
	respond(w, http.StatusOK, reports, err)
}

func (a *api) recordDefectAnswersTold(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DefectAnswersToldInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.RecordDefectAnswersTold(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) declineDefectReport(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DefectDeclineInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.DeclineDefectReport(r.Context(), id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) reopenDefectReport(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.ReopenDefectReport(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) acceptanceLinkFor(w http.ResponseWriter, r *http.Request) (store.ShareLink, bool) {
	link, ok := a.resolve(w, r)
	if !ok {
		return store.ShareLink{}, false
	}
	if link.Kind != store.ShareAcceptance {
		writeError(w, http.StatusBadRequest, "not_reportable", "這個連結不能回報要修的地方")
		return store.ShareLink{}, false
	}
	return link, true
}

func (a *api) clientUploadLink(w http.ResponseWriter, r *http.Request) (store.ShareLink, bool) {
	link, ok := a.resolve(w, r)
	if !ok {
		return store.ShareLink{}, false
	}
	switch link.Kind {
	case store.ShareProgress:
		return link, true
	case store.ShareAcceptance:
		c, err := a.store.GetCase(r.Context(), link.CaseID)
		if err != nil {
			writeStoreError(w, err)
			return store.ShareLink{}, false
		}
		if c.AcceptedAt == nil {
			return link, true
		}
	}
	writeError(w, http.StatusBadRequest, "not_repairable", "這個連結不能回報")
	return store.ShareLink{}, false
}

func (a *api) reportDefect(w http.ResponseWriter, r *http.Request) {
	link, ok := a.acceptanceLinkFor(w, r)
	if !ok {
		return
	}
	var input store.DefectReportInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if err := a.store.CreateDefectReport(r.Context(), link.CaseID, input, requester(r, input.Name)); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusCreated, view, err)
}

func (a *api) withdrawDefectReport(w http.ResponseWriter, r *http.Request) {
	link, ok := a.acceptanceLinkFor(w, r)
	if !ok {
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.WithdrawDefectReport(r.Context(), link.CaseID, id); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}
