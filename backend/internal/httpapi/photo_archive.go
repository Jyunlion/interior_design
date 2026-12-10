package httpapi

import (
	"archive/zip"
	"fmt"
	"io"
	"log/slog"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (a *api) exportCasePhotos(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	photos, err := a.store.ListArchivePhotos(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="case-%d-photos.zip"`, id))
	w.Header().Set("Cache-Control", "no-store")
	archive := zip.NewWriter(w)
	counts := map[string]int{}
	for _, photo := range photos {
		key := photo.Folder + "/" + photo.Label
		counts[key]++
		name := fmt.Sprintf("%s_%02d%s", key, counts[key], store.PhotoExtension(photo.ContentType))
		if err := a.addArchivePhoto(r, archive, name, photo.Photo); err != nil {
			slog.Warn("skip photo in archive", "photo", photo.ID, "error", err)
		}
	}
	if err := archive.Close(); err != nil {
		slog.Warn("close photo archive", "case", id, "error", err)
	}
}

func (a *api) addArchivePhoto(r *http.Request, archive *zip.Writer, name string, photo store.Photo) error {
	reader, _, err := a.store.OpenPhoto(r.Context(), photo)
	if err != nil {
		return err
	}
	defer func() { _ = reader.Close() }()
	entry, err := archive.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Store, Modified: a.store.Now()})
	if err != nil {
		return err
	}
	_, err = io.Copy(entry, reader)
	return err
}
