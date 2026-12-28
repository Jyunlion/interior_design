package httpapi

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerDocuments(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/documents":  a.listDocuments,
		"POST /api/cases/{id}/documents": a.uploadDocument,
		"GET /api/documents/{id}/file":   a.getDocumentFile,
		"DELETE /api/documents/{id}":     a.deleteDocument,
		"PUT /api/documents/{id}/trades": a.setDocumentTrades,
		"POST /api/documents/{id}/link":  a.documentLink,

		"GET /api/cases/{id}/drawing-views": a.listDrawingViews,

		"POST /api/documents/{id}/approval":          a.requestDocumentApproval,
		"POST /api/documents/{id}/approval/reminded": a.recordDocumentApprovalReminder,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/share/{token}/drawing-views", a.limitShareWrite(a.confirmDrawingView))
	mux.HandleFunc("GET /api/share/{token}/document", a.limitShareFile(a.getShareDocumentFile))
	mux.HandleFunc("GET /api/share/{token}/documents/{id}", a.limitShareFile(a.getShareProgressDocument))
}

func (a *api) listDocuments(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	documents, err := a.store.ListDocuments(r.Context(), id)
	respond(w, http.StatusOK, documents, err)
}

func (a *api) uploadDocument(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, store.MaxDocumentBytes+(1<<20))
	file, header, err := r.FormFile("file")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "請選擇檔案（PDF 或圖片，20 MB 以內）")
		return
	}
	defer func() { _ = file.Close() }()
	groupID, _ := strconv.ParseInt(r.FormValue("groupId"), 10, 64)
	input := store.DocumentInput{
		Title:         r.FormValue("title"),
		Category:      store.DocumentCategory(r.FormValue("category")),
		Note:          r.FormValue("note"),
		GroupID:       groupID,
		ClientVisible: r.FormValue("clientVisible") != "false",
		ContentType:   header.Header.Get("Content-Type"),
		Trades:        r.MultipartForm.Value["trades"],

		RevisionTrades: r.MultipartForm.Value["revisionTrades"],
		AffectsCrews:   r.FormValue("affectsCrews") != "false",
	}
	document, err := a.store.SaveDocument(r.Context(), id, input, file)
	respond(w, http.StatusCreated, document, err)
}

func (a *api) getDocumentFile(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	document, err := a.store.GetDocument(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	a.serveDocument(w, r, document)
}

func (a *api) deleteDocument(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteDocument(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) setDocumentTrades(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DocumentTradesInput
	if !decodeJSON(w, r, &input) {
		return
	}
	document, err := a.store.SetDocumentTrades(r.Context(), id, input)
	respond(w, http.StatusOK, document, err)
}

func (a *api) documentLink(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	document, err := a.store.GetDocument(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	token, err := a.store.EnsureShareLink(r.Context(), document.CaseID, store.ShareDocument, document.GroupID)
	respond(w, http.StatusOK, shareLinkResponse{Token: token}, err)
}

func (a *api) getShareDocumentFile(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	document, err := a.sharedDocument(r.Context(), link)
	if err != nil || document.CaseID != link.CaseID {
		writeError(w, http.StatusNotFound, "not_found", "找不到檔案")
		return
	}
	a.serveDocument(w, r, document)
}

func (a *api) getShareProgressDocument(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	document, err := a.store.GetDocument(r.Context(), id)
	if err != nil || document.CaseID != link.CaseID || !documentVisible(link.Kind, document) || (!document.Latest && !a.comparableDrawing(r.Context(), link, document)) {
		writeError(w, http.StatusNotFound, "not_found", "找不到檔案")
		return
	}
	a.serveDocument(w, r, document)
}

func documentVisible(kind store.ShareKind, document store.CaseDocument) bool {
	switch kind {
	case store.ShareProgress:
		return document.ClientVisible
	case store.ShareCrew:
		return document.Category == store.DocumentDrawing
	case store.SharePeer:
		return true
	default:
		return false
	}
}

func (a *api) servePlanImage(w http.ResponseWriter, r *http.Request, document store.CaseDocument) {
	reader, size, contentType, err := a.store.OpenPlanImage(r.Context(), document)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writePhoto(w, r, reader, size, contentType, fmt.Sprintf("%s-v%d%s", document.Title, document.Version, store.DocumentExtension(contentType)))
}

func (a *api) serveDocument(w http.ResponseWriter, r *http.Request, document store.CaseDocument) {
	if r.URL.Query().Get("size") == "plan" {
		a.servePlanImage(w, r, document)
		return
	}
	if r.URL.Query().Get("size") == "thumb" {
		reader, size, err := a.store.OpenDocumentThumb(r.Context(), document)
		if err == nil {
			writePhoto(w, r, reader, size, store.ThumbContentType, fmt.Sprintf("%s-v%d.jpg", document.Title, document.Version))
			return
		}
		if !errors.Is(err, store.ErrNoThumbnail) {
			writeStoreError(w, err)
			return
		}
		if document.Preview != "" {
			a.servePlanImage(w, r, document)
			return
		}
	}
	reader, size, err := a.store.OpenDocument(r.Context(), document)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	name := fmt.Sprintf("%s-v%d%s", document.Title, document.Version, store.DocumentExtension(document.ContentType))
	w.Header().Del("Content-Security-Policy")
	writePhoto(w, r, reader, size, document.ContentType, name)
}

func (a *api) sharedDocument(ctx context.Context, link store.ShareLink) (store.CaseDocument, error) {
	switch link.Kind {
	case store.ShareDocument:
		return a.store.LatestDocument(ctx, link.TargetID)
	case store.ShareDrawingApproval:
		return a.store.GetDocument(ctx, link.TargetID)
	default:
		return store.CaseDocument{}, store.ErrNotFound
	}
}

func (a *api) requestDocumentApproval(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	token, err := a.store.RequestDocumentApproval(r.Context(), id)
	respond(w, http.StatusOK, shareLinkResponse{Token: token}, err)
}

func (a *api) recordDocumentApprovalReminder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	document, err := a.store.RecordDocumentApprovalReminder(r.Context(), id)
	respond(w, http.StatusOK, document, err)
}

type shareDrawingApproval struct {
	Document      store.CaseDocument `json:"document"`
	LatestVersion int64              `json:"latestVersion"`
	Superseded    bool               `json:"superseded"`
}

func (a *api) buildDrawingApproval(ctx context.Context, link store.ShareLink) (*shareDrawingApproval, error) {
	document, err := a.store.GetDocument(ctx, link.TargetID)
	if err != nil {
		return nil, err
	}
	latest, err := a.store.LatestDocument(ctx, document.GroupID)
	if err != nil {
		return nil, err
	}
	shown := document.ForClient()
	if shown.PreviousApproval, err = a.store.PreviousDocumentApproval(ctx, document); err != nil {
		return nil, err
	}
	return &shareDrawingApproval{Document: shown, LatestVersion: latest.Version, Superseded: !document.Latest}, nil
}
