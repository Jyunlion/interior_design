package httpapi

import (
	"context"
	"errors"
	"io"
	"net/http"
	"os"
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
	uploadSilence       = 30 * time.Second
	choosePhotoPrompt   = "請選擇照片（15 MB 以內）"
	chooseReceiptPrompt = "請選擇截圖（15 MB 以內）"
)

type uploadRoom struct {
	bytes *semaphore.Weighted
	wait  time.Duration
	pace  uploadPace
}

type uploadPace struct {
	anySize time.Duration
	silence time.Duration
}

func (pace uploadPace) longest(size int64) time.Duration {
	return pace.anySize + time.Duration(size)*time.Second/uploadBytesPerSec
}

type pacedBody struct {
	io.ReadCloser
	connection *http.ResponseController
	silence    time.Duration
	finishBy   time.Time
	tooSlow    bool
}

func (room uploadRoom) paced(w http.ResponseWriter, r *http.Request) *pacedBody {
	return &pacedBody{
		ReadCloser: r.Body,
		connection: http.NewResponseController(w),
		silence:    room.pace.silence,
		finishBy:   time.Now().Add(room.pace.longest(uploadWeight(r.ContentLength))),
	}
}

func (b *pacedBody) Read(into []byte) (int, error) {
	deadline := time.Now().Add(b.silence)
	if b.finishBy.Before(deadline) {
		deadline = b.finishBy
	}
	_ = b.connection.SetReadDeadline(deadline)
	count, err := b.ReadCloser.Read(into)
	b.tooSlow = b.tooSlow || errors.Is(err, os.ErrDeadlineExceeded)
	return count, err
}

func (b *pacedBody) arrived() {
	_ = b.connection.SetReadDeadline(time.Time{})
}

func uploadWeight(contentLength int64) int64 {
	if contentLength < 0 || contentLength > maxUploadBody {
		return maxUploadBody
	}
	return contentLength
}

func newUploadRoom() uploadRoom {
	return uploadRoom{bytes: semaphore.NewWeighted(uploadBytesAtOnce), wait: uploadWait, pace: uploadPace{anySize: uploadAnySizeTime, silence: uploadSilence}}
}

func (room uploadRoom) enter(ctx context.Context, contentLength int64) (leave func(), ok bool) {
	weight := uploadWeight(contentLength)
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
	body := a.uploadRoom.paced(w, r)
	r.Body = http.MaxBytesReader(w, body, maxUploadBody)
	file, header, err := r.FormFile("photo")
	if body.tooSlow {
		writeError(w, http.StatusRequestTimeout, "upload_too_slow", "網路太慢，照片沒有傳完，請到訊號好一點的地方再傳一次")
		return
	}
	body.arrived()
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
