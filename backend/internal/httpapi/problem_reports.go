package httpapi

import (
	"io"
	"log/slog"
	"net/http"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerProblemReports(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/problem-reports":            a.listProblemReports,
		"POST /api/problem-reports":           a.reportProblem,
		"PUT /api/problem-reports/{id}":       listInput(a.store.ResolveProblemReport),
		"DELETE /api/problem-reports/{id}":    portfolioRemoval(a.store.DeleteProblemReport),
		"GET /api/problem-reports/{id}/photo": a.problemReportPhoto,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listProblemReports(w http.ResponseWriter, r *http.Request) {
	reports, err := a.store.ListProblemReports(r.Context())
	respond(w, http.StatusOK, reports, err)
}

func (a *api) reportProblem(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, store.MaxPhotoBytes+(1<<20))
	if err := r.ParseMultipartForm(1 << 20); err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "照片太大，請選 15 MB 以內的")
		return
	}
	defer func() { _ = r.MultipartForm.RemoveAll() }()
	input := store.ProblemReportInput{Page: r.FormValue("page"), Title: r.FormValue("title"), Note: r.FormValue("note"), Screen: r.FormValue("screen"), Device: r.UserAgent()}
	var photo io.Reader
	contentType := ""
	if file, header, err := r.FormFile("photo"); err == nil {
		defer func() { _ = file.Close() }()
		photo, contentType = file, header.Header.Get("Content-Type")
	}
	report, err := a.store.ReportProblem(r.Context(), input, contentType, photo)
	if err == nil {
		path, _, _ := strings.Cut(report.Page, "?")
		slog.Warn("the designer reported a problem", "event", "problem_reported", "id", report.ID, "page", path)
	}
	respond(w, http.StatusCreated, report, err)
}

func (a *api) problemReportPhoto(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	photo, err := a.store.ProblemReportPhoto(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	a.servePhoto(w, r, photo)
}
