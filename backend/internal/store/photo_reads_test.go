package store_test

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/png"
	"io"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

type countedOriginals struct {
	blob.Store
	open, most, total atomic.Int64
}

type countedReader struct {
	io.ReadCloser
	open *atomic.Int64
}

func (r countedReader) Close() error {
	r.open.Add(-1)
	return r.ReadCloser.Close()
}

func (c *countedOriginals) Open(ctx context.Context, name string) (io.ReadCloser, int64, error) {
	reader, size, err := c.Store.Open(ctx, name)
	if err != nil || strings.Contains(name, ".thumb.") || strings.Contains(name, ".screen.") {
		return reader, size, err
	}
	c.total.Add(1)
	now := c.open.Add(1)
	for most := c.most.Load(); now > most && !c.most.CompareAndSwap(most, now); most = c.most.Load() {
	}
	time.Sleep(20 * time.Millisecond)
	return countedReader{reader, &c.open}, size, nil
}

func storeCountingOriginals(t *testing.T) (*store.Store, *countedOriginals, int64) {
	t.Helper()
	dir, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	photos := &countedOriginals{Store: dir}
	s := storetest.OpenWithPhotos(t, photos)
	created, err := s.CreateCase(t.Context(), store.NewCaseInput{CaseInput: store.CaseInput{Name: "照片"}})
	if err != nil {
		t.Fatal(err)
	}
	return s, photos, created.ID
}

func TestPhotosBeingResizedAreReadOneAtATime(t *testing.T) {
	t.Parallel()
	s, photos, caseID := storeCountingOriginals(t)
	var encoded bytes.Buffer
	if err := png.Encode(&encoded, image.NewRGBA(image.Rect(0, 0, 1000, 700))); err != nil {
		t.Fatal(err)
	}
	photo, err := s.SavePhoto(t.Context(), caseID, "image/png", &encoded)
	if err != nil {
		t.Fatal(err)
	}
	var visitors sync.WaitGroup
	for range 8 {
		visitors.Go(func() {
			reader, _, err := s.OpenPhotoSized(t.Context(), photo, store.ThumbSize)
			if err != nil {
				t.Errorf("open thumbnail: %v", err)
				return
			}
			_ = reader.Close()
		})
	}
	visitors.Wait()
	if photos.most.Load() != 1 || photos.total.Load() != 1 {
		t.Errorf("8 visitors read the original %d times, %d at once; want once", photos.total.Load(), photos.most.Load())
	}
}

func TestHEICPhotosAreNotReadToFindOutTheyHaveNoThumbnail(t *testing.T) {
	t.Parallel()
	s, photos, caseID := storeCountingOriginals(t)
	photo, err := s.SavePhoto(t.Context(), caseID, "image/heic", strings.NewReader("\x00\x00\x00\x18ftypheic\x00\x00\x00\x00"))
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := s.OpenPhotoSized(t.Context(), photo, store.ScreenSize); !errors.Is(err, store.ErrNoThumbnail) {
		t.Fatalf("err = %v, want ErrNoThumbnail", err)
	}
	if photos.total.Load() != 0 {
		t.Error("the whole HEIC file was read although it cannot be resized")
	}
}
