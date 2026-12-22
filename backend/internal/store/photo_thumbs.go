package store

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	_ "image/png"
	"io"
	"sync"

	"golang.org/x/image/draw"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
)

const (
	ThumbContentType = "image/jpeg"
	thumbMaxEdge     = 480
	thumbQuality     = 75
	thumbSuffix      = ".thumb.jpg"
	maxDecodedBytes  = 96 << 20
)

var ErrNoThumbnail = errors.New("photo has no thumbnail")

var thumbnailing sync.Mutex

func thumbName(fileName string) string {
	return fileName + thumbSuffix
}

func withThumbs(fileNames []string) []string {
	files := make([]string, 0, 2*len(fileNames))
	for _, name := range fileNames {
		files = append(files, name, thumbName(name))
	}
	return files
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
	if err := checkDecodedSize(data); err != nil {
		return nil, err
	}
	thumbnailing.Lock()
	defer thumbnailing.Unlock()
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

func checkDecodedSize(data []byte) error {
	config, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return fmt.Errorf("%w: %w", ErrNoThumbnail, err)
	}
	decoded := int64(config.Width) * int64(config.Height) * decodedBytesPerPixel(config.ColorModel)
	if config.Width <= 0 || config.Height <= 0 || decoded > maxDecodedBytes {
		return fmt.Errorf("%w: %dx%d photo is too large to decode", ErrNoThumbnail, config.Width, config.Height)
	}
	return nil
}

func decodedBytesPerPixel(model color.Model) int64 {
	if _, paletted := model.(color.Palette); paletted {
		return 1
	}
	switch model {
	case color.GrayModel, color.AlphaModel:
		return 1
	case color.Gray16Model, color.Alpha16Model:
		return 2
	case color.YCbCrModel:
		return 3
	case color.RGBAModel, color.NRGBAModel, color.CMYKModel:
		return 4
	default:
		return 8
	}
}
