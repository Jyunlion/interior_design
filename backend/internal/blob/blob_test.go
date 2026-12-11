package blob

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

func exercise(t *testing.T, store Store) {
	t.Helper()
	ctx := context.Background()
	if err := store.Put(ctx, "a.jpg", "image/jpeg", []byte("photo-bytes")); err != nil {
		t.Fatalf("put: %v", err)
	}
	reader, size, err := store.Open(ctx, "a.jpg")
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	data, _ := io.ReadAll(reader)
	_ = reader.Close()
	if string(data) != "photo-bytes" || size != int64(len(data)) {
		t.Fatalf("got %q size %d", data, size)
	}
	if err := store.Delete(ctx, "a.jpg"); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if _, _, err := store.Open(ctx, "a.jpg"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("open after delete: %v", err)
	}
}

func TestDir(t *testing.T) {
	dir, err := NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	exercise(t, dir)
}

func TestDirCreatesNestedFolders(t *testing.T) {
	ctx := context.Background()
	dir, err := NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := dir.Put(ctx, "backups/one.json.gz", "application/gzip", []byte("backup")); err != nil {
		t.Fatalf("put nested: %v", err)
	}
	reader, size, err := dir.Open(ctx, "backups/one.json.gz")
	if err != nil || size != int64(len("backup")) {
		t.Fatalf("open nested: %v size %d", err, size)
	}
	_ = reader.Close()
	if err := dir.Put(ctx, "../escape.txt", "text/plain", []byte("x")); err == nil {
		t.Fatal("names outside the folder must be refused")
	}
}

type fakeGCS struct {
	mu      sync.Mutex
	objects map[string][]byte
}

func (f *fakeGCS) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Authorization") != "Bearer test-token" {
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	switch {
	case r.Method == http.MethodPost && r.URL.Path == "/upload/storage/v1/b/bucket/o":
		data, _ := io.ReadAll(r.Body)
		f.objects[r.URL.Query().Get("name")] = data
		w.WriteHeader(http.StatusOK)
	case strings.HasPrefix(r.URL.Path, "/storage/v1/b/bucket/o/"):
		name := strings.TrimPrefix(r.URL.Path, "/storage/v1/b/bucket/o/")
		data, ok := f.objects[name]
		if !ok {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		if r.Method == http.MethodDelete {
			delete(f.objects, name)
			w.WriteHeader(http.StatusNoContent)
			return
		}
		_, _ = w.Write(data)
	default:
		w.WriteHeader(http.StatusBadRequest)
	}
}

func TestGCS(t *testing.T) {
	server := httptest.NewServer(&fakeGCS{objects: map[string][]byte{}})
	t.Cleanup(server.Close)
	token := func(context.Context) (string, error) { return "test-token", nil }
	exercise(t, NewGCSWith("bucket", server.URL, server.Client(), token))
}

func TestWithPrefixKeepsObjectsApart(t *testing.T) {
	ctx := context.Background()
	server := httptest.NewServer(&fakeGCS{objects: map[string][]byte{}})
	t.Cleanup(server.Close)
	token := func(context.Context) (string, error) { return "test-token", nil }
	shared := NewGCSWith("bucket", server.URL, server.Client(), token)
	dev := WithPrefix(shared, "dev/")
	exercise(t, dev)
	if err := dev.Put(ctx, "b.jpg", "image/jpeg", []byte("dev-bytes")); err != nil {
		t.Fatalf("put: %v", err)
	}
	if _, _, err := shared.Open(ctx, "b.jpg"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unprefixed open: %v", err)
	}
	reader, _, err := shared.Open(ctx, "dev/b.jpg")
	if err != nil {
		t.Fatalf("prefixed open: %v", err)
	}
	_ = reader.Close()
}

func TestWithEmptyPrefixReturnsStore(t *testing.T) {
	dir, err := NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if WithPrefix(dir, "") != Store(dir) {
		t.Fatal("empty prefix should return the store unchanged")
	}
}
