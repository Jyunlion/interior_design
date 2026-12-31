package store_test

import (
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

type failingUploads struct {
	blob.Store
	failure error
}

func (f *failingUploads) PutStream(ctx context.Context, name, contentType string, source io.Reader) error {
	if f.failure != nil {
		return f.failure
	}
	return f.Store.PutStream(ctx, name, contentType, source)
}

func writes(text string) func(io.Writer) error {
	return func(w io.Writer) error {
		_, err := io.WriteString(w, text)
		return err
	}
}

func TestFailedSecondBackupOfTheDayKeepsTheFirst(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	files, err := blob.NewDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	uploads := &failingUploads{Store: files}
	s := storetest.OpenWithPhotos(t, uploads)
	morning := time.Date(2026, 12, 31, 1, 0, 0, 0, time.UTC)
	storedFiles := func() int {
		entries, err := os.ReadDir(filepath.Join(dir, "backups"))
		if err != nil {
			t.Fatal(err)
		}
		return len(entries)
	}
	requireLatest := func(want string) {
		t.Helper()
		latest, err := s.LatestAutoBackup(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		reader, size, err := s.OpenAutoBackup(t.Context(), latest)
		if err != nil {
			t.Fatalf("the good backup is gone: %v", err)
		}
		defer func() { _ = reader.Close() }()
		content, err := io.ReadAll(reader)
		if err != nil || string(content) != want || size != latest.SizeBytes || storedFiles() != 1 {
			t.Fatalf("latest backup: %q size %d of %+v, %d files, %v", content, size, latest, storedFiles(), err)
		}
	}

	if _, err := s.SaveAutoBackup(t.Context(), morning, writes("good")); err != nil {
		t.Fatal(err)
	}
	refused := errors.New("status 503")
	uploads.failure = refused
	if _, err := s.SaveAutoBackup(t.Context(), morning.Add(time.Hour), writes("again")); !errors.Is(err, refused) {
		t.Fatalf("upload failure: %v", err)
	}
	requireLatest("good")
	uploads.failure = nil
	broken := errors.New("database went away")
	_, err = s.SaveAutoBackup(t.Context(), morning.Add(2*time.Hour), func(w io.Writer) error {
		_, _ = io.WriteString(w, "half")
		return broken
	})
	if !errors.Is(err, broken) {
		t.Fatalf("export failure: %v", err)
	}
	requireLatest("good")

	if _, err := s.SaveAutoBackup(t.Context(), morning.Add(3*time.Hour), writes("better")); err != nil {
		t.Fatal(err)
	}
	requireLatest("better")
	if waiting, err := s.RetryFileDeletions(t.Context()); err != nil || waiting != (store.FileDeletions{}) {
		t.Fatalf("the replaced backup is deleted at once: %+v %v", waiting, err)
	}
}
