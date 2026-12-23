package httpapi

import (
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) registerMaterials(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/materials":                                        a.listMaterials,
		"POST /api/materials":                                       a.createMaterial,
		"GET /api/materials/{id}":                                   a.getMaterial,
		"PUT /api/materials/{id}":                                   a.updateMaterial,
		"DELETE /api/materials/{id}":                                a.deleteMaterial,
		"POST /api/material-photos":                                 a.uploadMaterialPhoto,
		"GET /api/material-photos/{id}":                             a.getMaterialPhoto,
		"POST /api/cases/{id}/selection-from-material/{materialId}": a.selectionFromMaterial,
		"POST /api/selections/{id}/material":                        a.saveSelectionAsMaterial,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listMaterials(w http.ResponseWriter, r *http.Request) {
	materials, err := a.store.ListMaterials(r.Context())
	respond(w, http.StatusOK, materials, err)
}

func (a *api) createMaterial(w http.ResponseWriter, r *http.Request) {
	var input store.MaterialInput
	if !decodeJSON(w, r, &input) {
		return
	}
	material, err := a.store.CreateMaterial(r.Context(), input)
	respond(w, http.StatusCreated, material, err)
}

func (a *api) getMaterial(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	material, err := a.store.GetMaterial(r.Context(), id)
	respond(w, http.StatusOK, material, err)
}

func (a *api) updateMaterial(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.MaterialInput
	if !decodeJSON(w, r, &input) {
		return
	}
	material, err := a.store.UpdateMaterial(r.Context(), id, input)
	respond(w, http.StatusOK, material, err)
}

func (a *api) deleteMaterial(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if err := a.store.DeleteMaterial(r.Context(), id); err != nil {
		writeStoreError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *api) uploadMaterialPhoto(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, store.MaxPhotoBytes+(1<<20))
	file, header, err := r.FormFile("photo")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", "請選擇照片（15 MB 以內）")
		return
	}
	defer func() { _ = file.Close() }()
	id, err := a.store.SaveMaterialPhoto(r.Context(), header.Header.Get("Content-Type"), file)
	respond(w, http.StatusCreated, map[string]int64{"id": id}, err)
}

func (a *api) getMaterialPhoto(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	photo, err := a.store.GetMaterialPhoto(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	a.servePhoto(w, r, photo)
}

func (a *api) selectionFromMaterial(w http.ResponseWriter, r *http.Request) {
	caseID, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	materialID, ok := pathID(w, r, "materialId")
	if !ok {
		return
	}
	selection, err := a.store.SelectionFromMaterial(r.Context(), caseID, materialID)
	respond(w, http.StatusOK, selection, err)
}

func (a *api) saveSelectionAsMaterial(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	saved, err := a.store.SaveSelectionAsMaterial(r.Context(), id)
	respondSavedMaterial(w, saved, err)
}

func respondSavedMaterial(w http.ResponseWriter, saved store.SavedMaterial, err error) {
	status := http.StatusOK
	if saved.Created {
		status = http.StatusCreated
	}
	respond(w, status, saved, err)
}
