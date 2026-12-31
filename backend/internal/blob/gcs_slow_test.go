package blob

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

const shortLimit = 200 * time.Millisecond

func slowGCS(t *testing.T, handle http.HandlerFunc) *GCS {
	t.Helper()
	server := httptest.NewServer(handle)
	t.Cleanup(server.Close)
	gcs := NewGCS("bucket")
	gcs.baseURL, gcs.limit = server.URL, shortLimit
	gcs.token = func(context.Context) (string, error) { return "test-token", nil }
	return gcs
}

func TestGCSClientHasNoLimitOnTheWholeDownload(t *testing.T) {
	if client := NewGCS("bucket").client; client.Timeout != 0 {
		t.Fatalf("a download may take longer than %s on a slow phone", client.Timeout)
	}
}

func TestGCSKeepsASlowDownloadGoing(t *testing.T) {
	gcs := slowGCS(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Length", "6")
		for range 6 {
			_, _ = w.Write([]byte("x"))
			_ = http.NewResponseController(w).Flush()
			time.Sleep(shortLimit / 4)
		}
	})
	reader, _, err := gcs.Open(t.Context(), "plan.pdf")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = reader.Close() }()
	first := make([]byte, 1)
	if _, err := io.ReadFull(reader, first); err != nil {
		t.Fatal(err)
	}
	time.Sleep(2 * shortLimit)
	if rest, err := io.ReadAll(reader); err != nil || len(rest) != 5 {
		t.Fatalf("a phone slower than the limit got %d more bytes: %v", len(rest), err)
	}
}

func TestGCSGivesUpOnAStalledDownload(t *testing.T) {
	gcs := slowGCS(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Length", "2")
		_, _ = w.Write([]byte("x"))
		_ = http.NewResponseController(w).Flush()
		<-r.Context().Done()
	})
	reader, _, err := gcs.Open(t.Context(), "plan.pdf")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = reader.Close() }()
	if _, err := io.ReadAll(reader); !errors.Is(err, errStalled) {
		t.Fatalf("stalled download: %v", err)
	}
}

func TestGCSUploadsLimitTheSilenceNotTheWholeUpload(t *testing.T) {
	const size, limit = 48 << 20, time.Second
	slow := slowGCS(t, func(_ http.ResponseWriter, r *http.Request) {
		buffer := make([]byte, size/16)
		for {
			if _, err := io.ReadFull(r.Body, buffer); err != nil {
				return
			}
			time.Sleep(limit / 10)
		}
	})
	slow.limit = limit
	if err := slow.Put(t.Context(), "big.pdf", "application/pdf", make([]byte, size)); err != nil {
		t.Fatalf("slow but moving upload: %v", err)
	}
	stalled := slowGCS(t, func(_ http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		<-r.Context().Done()
	})
	if err := stalled.Put(t.Context(), "a.jpg", "image/jpeg", []byte("photo")); !errors.Is(err, errStalled) {
		t.Fatalf("stalled upload: %v", err)
	}
}

func TestGCSGivesUpOnAStalledDelete(t *testing.T) {
	stalled := slowGCS(t, func(_ http.ResponseWriter, r *http.Request) { <-r.Context().Done() })
	if err := stalled.Delete(t.Context(), "a.jpg"); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("stalled delete: %v", err)
	}
}

func TestGCSStreamsAnUploadAtThePaceOfItsSource(t *testing.T) {
	fake := &fakeGCS{objects: map[string][]byte{}}
	server := httptest.NewServer(fake)
	t.Cleanup(server.Close)
	gcs := NewGCSWith("bucket", server.URL, server.Client(), func(context.Context) (string, error) { return "test-token", nil })
	gcs.limit = shortLimit
	reader, writer := io.Pipe()
	go func() {
		_, _ = writer.Write([]byte("first,"))
		time.Sleep(2 * shortLimit)
		_, _ = writer.Write([]byte("second"))
		_ = writer.Close()
	}()
	if err := gcs.PutStream(t.Context(), "backup.gz", "application/gzip", reader); err != nil || string(fake.objects["backup.gz"]) != "first,second" {
		t.Fatalf("streamed upload: %v %q", err, fake.objects["backup.gz"])
	}
}
