package httpapi

import (
	"context"
	"io"
	"net/http"
	"strconv"
	"time"

	"golang.org/x/sync/semaphore"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	maxUploadBody       = store.MaxPhotoBytes + (1 << 20)
	uploadBytesAtOnce   = 3 * maxUploadBody
	uploadWait          = 30 * time.Second
	uploadRetrySeconds  = 10
	uploadAnySizeTime   = 2 * time.Minute
	uploadBytesPerSec   = 128 << 10
	choosePhotoPrompt   = "請選擇照片（15 MB 以內）"
	chooseReceiptPrompt = "請選擇截圖（15 MB 以內）"
)

type uploadRoom struct {
	bytes *semaphore.Weighted
	wait  time.Duration
	pace  bodyPace
}

func newUploadRoom() uploadRoom {
	return uploadRoom{bytes: semaphore.NewWeighted(uploadBytesAtOnce), wait: uploadWait, pace: bodyPace{anySize: uploadAnySizeTime, silence: bodySilence, bytesPerSec: uploadBytesPerSec}}
}

func (room uploadRoom) enter(ctx context.Context, contentLength int64) (leave func(), ok bool) {
	weight := expectedBytes(contentLength, maxUploadBody)
	waiting, cancel := context.WithTimeout(ctx, room.wait)
	defer cancel()
	if room.bytes.Acquire(waiting, weight) != nil {
		return nil, false
	}
	return func() { room.bytes.Release(weight) }, true
}

func (a *api) receiveSharedPhoto(w http.ResponseWriter, r *http.Request, prompt string, save func(contentType string, file io.Reader) (int64, error)) {
	leave, ok := a.uploadRoom.enter(r.Context(), r.ContentLength)
	if !ok {
		w.Header().Set("Retry-After", strconv.Itoa(uploadRetrySeconds))
		writeError(w, http.StatusServiceUnavailable, "uploads_busy", "現在同時有很多照片在上傳，請稍等一下再傳一次")
		return
	}
	defer leave()
	body := pacedBodyOf(w, r)
	body.setPace(a.uploadRoom.pace, expectedBytes(r.ContentLength, maxUploadBody))
	r.Body = http.MaxBytesReader(w, body, maxUploadBody)
	file, header, err := r.FormFile("photo")
	if body.tooSlow {
		writeError(w, http.StatusRequestTimeout, "upload_too_slow", "網路太慢，照片沒有傳完，請到訊號好一點的地方再傳一次")
		return
	}
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid", prompt)
		return
	}
	defer func() { _ = file.Close() }()
	a.shareUploads.Lock()
	id, err := save(header.Header.Get("Content-Type"), file)
	a.shareUploads.Unlock()
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]int64{"id": id})
}
