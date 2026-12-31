package httpapi

import (
	"errors"
	"io"
	"net/http"
	"os"
	"time"
)

const bodySilence = 30 * time.Second

var defaultBodyPaces = bodyPaces{
	any:  bodyPace{anySize: 2 * time.Minute, silence: bodySilence, bytesPerSec: 32 << 10},
	json: bodyPace{anySize: bodySilence, silence: bodySilence, bytesPerSec: 16 << 10},
}

type bodyPaces struct {
	any  bodyPace
	json bodyPace
}

type bodyPace struct {
	anySize     time.Duration
	silence     time.Duration
	bytesPerSec int64
}

func (pace bodyPace) longest(size int64) time.Duration {
	return pace.anySize + time.Duration(size)*time.Second/time.Duration(pace.bytesPerSec)
}

type pacedBody struct {
	io.ReadCloser
	connection *http.ResponseController
	paces      bodyPaces
	silence    time.Duration
	finishBy   time.Time
	tooSlow    bool
}

func pacedBodyOf(w http.ResponseWriter, r *http.Request) *pacedBody {
	if body, ok := r.Body.(*pacedBody); ok {
		return body
	}
	return &pacedBody{ReadCloser: r.Body, connection: http.NewResponseController(w), paces: defaultBodyPaces}
}

func limitBody(w http.ResponseWriter, r *http.Request, limit int64) *pacedBody {
	body := pacedBodyOf(w, r)
	r.Body = http.MaxBytesReader(w, body, limit)
	return body
}

func (b *pacedBody) refuse(w http.ResponseWriter, prompt string) {
	if b.tooSlow {
		writeError(w, http.StatusRequestTimeout, "upload_too_slow", "網路太慢，沒有傳完，請到訊號好一點的地方再傳一次")
		return
	}
	writeError(w, http.StatusBadRequest, "invalid", prompt)
}

func (b *pacedBody) setPace(pace bodyPace, expected int64) {
	b.silence = pace.silence
	b.finishBy = time.Now().Add(pace.longest(expected))
}

func expectedBytes(contentLength, limit int64) int64 {
	if contentLength < 0 || contentLength > limit {
		return limit
	}
	return contentLength
}

func (b *pacedBody) Read(into []byte) (int, error) {
	b.waitForMore()
	count, err := b.ReadCloser.Read(into)
	b.tooSlow = b.tooSlow || errors.Is(err, os.ErrDeadlineExceeded)
	if errors.Is(err, io.EOF) {
		_ = b.connection.SetReadDeadline(time.Time{})
	}
	return count, err
}

func (b *pacedBody) waitForMore() {
	deadline := time.Now().Add(b.silence)
	if b.finishBy.Before(deadline) {
		deadline = b.finishBy
	}
	_ = b.connection.SetReadDeadline(deadline)
}

func withPacedBodies(next http.Handler, paces bodyPaces) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Body == nil || r.Body == http.NoBody {
			next.ServeHTTP(w, r)
			return
		}
		body := &pacedBody{ReadCloser: r.Body, connection: http.NewResponseController(w), paces: paces}
		body.setPace(paces.any, expectedBytes(r.ContentLength, maxAnyBody))
		body.waitForMore()
		paced := r.WithContext(r.Context())
		paced.Body = body
		next.ServeHTTP(w, paced)
	})
}
