package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type clientIntakeView struct {
	Kind   store.ShareKind        `json:"kind"`
	Studio *store.Studio          `json:"studio,omitempty"`
	Logo   *store.StudioLogo      `json:"logo,omitempty"`
	Color  string                 `json:"color,omitempty"`
	Intake store.ClientIntakeForm `json:"intake"`
}

func (a *api) registerClientIntakes(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/client-intakes":                a.listClientIntakes,
		"POST /api/client-intakes":               a.createClientIntake,
		"GET /api/client-intakes/{id}":           a.getClientIntake,
		"PUT /api/client-intakes/{id}":           a.updateClientIntake,
		"POST /api/client-intakes/{id}/disable":  a.disableClientIntake,
		"POST /api/client-intakes/{id}/enable":   a.enableClientIntake,
		"POST /api/client-intakes/{id}/case":     a.createCaseFromIntake,
		"POST /api/client-intakes/{id}/reminded": a.recordClientIntakeReminder,
		"PUT /api/client-intakes/{id}/meeting":   a.setIntakeMeeting,
		"GET /api/client-intake-photos/{id}":     a.getClientIntakePhoto,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("PUT /api/share/{token}/intake", a.limitShareWrite(a.submitClientIntake))
	mux.HandleFunc("POST /api/share/{token}/intake-photos", a.limitShareWrite(a.uploadClientIntakePhoto))
	mux.HandleFunc("GET /api/share/{token}/intake-photos/{id}", a.getShareIntakePhoto)
}

func (a *api) listClientIntakes(w http.ResponseWriter, r *http.Request) {
	intakes, err := a.store.ListClientIntakes(r.Context())
	respond(w, http.StatusOK, intakes, err)
}

func (a *api) createClientIntake(w http.ResponseWriter, r *http.Request) {
	var input store.ClientIntakeCreateInput
	if !decodeJSON(w, r, &input) {
		return
	}
	intake, err := a.store.CreateClientIntake(r.Context(), input)
	respond(w, http.StatusCreated, intake, err)
}

func (a *api) getClientIntake(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	intake, err := a.store.GetClientIntake(r.Context(), id)
	respond(w, http.StatusOK, intake, err)
}

func (a *api) updateClientIntake(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ClientIntakeCreateInput
	if !decodeJSON(w, r, &input) {
		return
	}
	intake, err := a.store.UpdateClientIntake(r.Context(), id, input)
	respond(w, http.StatusOK, intake, err)
}

func (a *api) disableClientIntake(w http.ResponseWriter, r *http.Request) {
	a.setClientIntakeDisabled(w, r, true)
}

func (a *api) enableClientIntake(w http.ResponseWriter, r *http.Request) {
	a.setClientIntakeDisabled(w, r, false)
}

func (a *api) setClientIntakeDisabled(w http.ResponseWriter, r *http.Request, disabled bool) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	intake, err := a.store.SetClientIntakeDisabled(r.Context(), id, disabled)
	respond(w, http.StatusOK, intake, err)
}

func (a *api) recordClientIntakeReminder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	intake, err := a.store.RecordClientIntakeReminder(r.Context(), id)
	respond(w, http.StatusOK, intake, err)
}

func (a *api) setIntakeMeeting(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.IntakeMeetingInput
	if !decodeJSON(w, r, &input) {
		return
	}
	intake, err := a.store.SetIntakeMeeting(r.Context(), id, input)
	respond(w, http.StatusOK, intake, err)
}

func (a *api) createCaseFromIntake(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.CaseInput
	if !decodeJSON(w, r, &input) {
		return
	}
	created, err := a.store.CreateCaseFromIntake(r.Context(), id, input)
	respond(w, http.StatusCreated, created, err)
}

func (a *api) getClientIntakePhoto(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	photo, err := a.store.ClientIntakePhoto(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	a.serveIntakePhoto(w, r, id, photo)
}

func (a *api) serveIntakePhoto(w http.ResponseWriter, r *http.Request, id int64, photo store.IntakePhoto) {
	if photoSize, ok := photoSizes[r.URL.Query().Get("size")]; ok {
		reader, size, err := a.store.OpenIntakePhotoSized(r.Context(), photo, photoSize)
		if err == nil {
			writePhoto(w, r, reader, size, store.ThumbContentType, photoFileName(id, store.ThumbContentType))
			return
		}
		if !errors.Is(err, store.ErrNoThumbnail) {
			writeStoreError(w, err)
			return
		}
	}
	reader, size, err := a.store.OpenIntakePhoto(r.Context(), photo)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writePhoto(w, r, reader, size, photo.ContentType, photoFileName(id, photo.ContentType))
}

func intakeLinkGone(w http.ResponseWriter) {
	writeError(w, http.StatusNotFound, "link_not_found", unknownLinkMessage)
}

func shareNoStore(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
}

func (a *api) buildClientIntakeView(ctx context.Context, token string) (clientIntakeView, error) {
	form, err := a.store.ClientIntakeFormByToken(ctx, token)
	if err != nil {
		return clientIntakeView{}, err
	}
	view := clientIntakeView{Kind: store.ShareClientIntake, Intake: form}
	if view.Studio, view.Color, err = a.studioWithColor(ctx); err != nil {
		return clientIntakeView{}, err
	}
	view.Logo, err = a.store.GetStudioLogo(ctx)
	return view, err
}

func (a *api) serveClientIntake(w http.ResponseWriter, r *http.Request, token string) bool {
	view, err := a.buildClientIntakeView(r.Context(), token)
	if errors.Is(err, store.ErrNotFound) {
		return false
	}
	if err == nil && !a.authenticated(r) {
		if _, err := a.store.RecordClientIntakeOpen(r.Context(), token); err != nil {
			slog.Error("record client intake open", "error", err)
		}
	}
	shareNoStore(w)
	respond(w, http.StatusOK, view, err)
	return true
}

func (a *api) submitClientIntake(w http.ResponseWriter, r *http.Request) {
	shareNoStore(w)
	token := r.PathValue("token")
	var input store.ClientIntakeInput
	if !decodeJSON(w, r, &input) {
		return
	}
	err := a.store.SubmitClientIntake(r.Context(), token, input)
	if errors.Is(err, store.ErrNotFound) {
		intakeLinkGone(w)
		return
	}
	if err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildClientIntakeView(r.Context(), token)
	respond(w, http.StatusOK, view, err)
}

func (a *api) uploadClientIntakePhoto(w http.ResponseWriter, r *http.Request) {
	shareNoStore(w)
	r.Body = http.MaxBytesReader(w, r.Body, store.MaxPhotoBytes+(1<<20))
	file, header, err := r.FormFile("photo")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "請選擇照片（15 MB 以內）")
		return
	}
	defer func() { _ = file.Close() }()
	a.shareUploads.Lock()
	id, err := a.store.SaveClientIntakePhoto(r.Context(), r.PathValue("token"), header.Header.Get("Content-Type"), file)
	a.shareUploads.Unlock()
	if errors.Is(err, store.ErrNotFound) {
		intakeLinkGone(w)
		return
	}
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]int64{"id": id})
}

func (a *api) getShareIntakePhoto(w http.ResponseWriter, r *http.Request) {
	shareNoStore(w)
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	photo, err := a.store.ClientIntakePhotoByToken(r.Context(), r.PathValue("token"), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	a.serveIntakePhoto(w, r, id, photo)
}
