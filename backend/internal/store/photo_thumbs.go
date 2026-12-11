package store

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	_ "image/png"
	"io"

	"golang.org/x/image/draw"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
)

const (
	ThumbContentType = "image/jpeg"
	thumbMaxEdge     = 480
	thumbQuality     = 75
	thumbSuffix      = ".thumb.jpg"
)

var ErrNoThumbnail = errors.New("photo has no thumbnail")

func thumbName(fileName string) string {
	return fileName + thumbSuffix
}

func (s *Store) OpenPhotoThumb(ctx context.Context, photo Photo) (io.ReadCloser, int64, error) {
	reader, size, err := s.openServableBlob(ctx, thumbName(photo.fileName))
	if err == nil {
		return reader, size, nil
	}
	if !errors.Is(err, blob.ErrNotFound) {
		return nil, 0, fmt.Errorf("open thumbnail: %w", err)
	}
	original, _, err := s.OpenPhoto(ctx, photo)
	if err != nil {
		return nil, 0, err
	}
	data, err := makeThumbnail(original)
	_ = original.Close()
	if err != nil {
		return nil, 0, err
	}
	if err := s.photos.Put(ctx, thumbName(photo.fileName), ThumbContentType, data); err != nil {
		return nil, 0, fmt.Errorf("save thumbnail: %w", err)
	}
	return io.NopCloser(bytes.NewReader(data)), int64(len(data)), nil
}

func makeThumbnail(source io.Reader) ([]byte, error) {
	data, err := io.ReadAll(io.LimitReader(source, MaxPhotoBytes))
	if err != nil {
		return nil, fmt.Errorf("read photo: %w", err)
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrNoThumbnail, err)
	}
	bounds := img.Bounds()
	if max(bounds.Dx(), bounds.Dy()) <= thumbMaxEdge {
		return nil, fmt.Errorf("%w: photo is already small", ErrNoThumbnail)
	}
	width, height := thumbSize(bounds.Dx(), bounds.Dy())
	thumb := image.NewRGBA(image.Rect(0, 0, width, height))
	draw.CatmullRom.Scale(thumb, thumb.Bounds(), img, bounds, draw.Src, nil)
	var out bytes.Buffer
	if err := jpeg.Encode(&out, applyOrientation(thumb, jpegOrientation(data)), &jpeg.Options{Quality: thumbQuality}); err != nil {
		return nil, fmt.Errorf("encode thumbnail: %w", err)
	}
	return out.Bytes(), nil
}

func thumbSize(width, height int) (int, int) {
	longest := max(width, height)
	return max(1, width*thumbMaxEdge/longest), max(1, height*thumbMaxEdge/longest)
}
