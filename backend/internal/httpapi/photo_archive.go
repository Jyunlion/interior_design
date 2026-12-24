package httpapi

import (
	"archive/zip"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/photometa"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const missingPhotosName = "沒有放進來的照片.txt"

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
	missing := []string{}
	for _, photo := range photos {
		key := photo.Folder + "/" + photo.Label
		counts[key]++
		name := fmt.Sprintf("%s_%02d%s", key, counts[key], store.PhotoExtension(photo.ContentType))
		if err := a.addArchivePhoto(r, archive, name, photo.Photo); err != nil {
			missing = append(missing, name)
			slog.Warn("skip photo in archive", "photo", photo.ID, "error", err)
		}
	}
	if err := a.listMissingPhotos(archive, missing); err != nil {
		slog.Warn("list photos missing from archive", "case", id, "error", err)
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
	return photometa.StripKeepingTime(&archiveEntry{create: func() (io.Writer, error) {
		return archive.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Store, Modified: a.store.Now()})
	}}, reader)
}

func (a *api) listMissingPhotos(archive *zip.Writer, missing []string) error {
	if len(missing) == 0 {
		return nil
	}
	entry, err := archive.CreateHeader(&zip.FileHeader{Name: missingPhotosName, Method: zip.Store, Modified: a.store.Now()})
	if err != nil {
		return err
	}
	_, err = io.WriteString(entry, "\ufeff這幾張讀不到或無法去掉拍攝地點，請到案件裡下載原檔：\r\n"+strings.Join(missing, "\r\n")+"\r\n")
	return err
}

type archiveEntry struct {
	create func() (io.Writer, error)
	writer io.Writer
}

func (e *archiveEntry) Write(p []byte) (int, error) {
	if e.writer == nil {
		writer, err := e.create()
		if err != nil {
			return 0, err
		}
		e.writer = writer
	}
	return e.writer.Write(p)
}
