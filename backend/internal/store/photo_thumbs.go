package store

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	_ "image/png"
	"io"
	"strings"
	"sync"

	"golang.org/x/image/draw"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
)

const (
	ThumbContentType = "image/jpeg"
	maxDecodedBytes  = 96 << 20
)

type PhotoSize struct {
	suffix  string
	maxEdge int
	quality int
}

var (
	ThumbSize  = PhotoSize{suffix: ".thumb.jpg", maxEdge: 480, quality: 75}
	ScreenSize = PhotoSize{suffix: ".screen.jpg", maxEdge: 1280, quality: 78}
)

var ErrNoThumbnail = errors.New("photo has no thumbnail")

var thumbnailing sync.Mutex

func (size PhotoSize) nameOf(fileName string) string {
	return fileName + size.suffix
}

func (photo Photo) Version(size PhotoSize) string {
	sum := sha256.Sum256(fmt.Appendf(nil, "%s|%d|%d", size.nameOf(photo.fileName), size.maxEdge, size.quality))
	return hex.EncodeToString(sum[:12])
}

func withThumbs(fileNames []string) []string {
	files := make([]string, 0, 3*len(fileNames))
	for _, name := range fileNames {
		files = append(files, name, ThumbSize.nameOf(name), ScreenSize.nameOf(name))
	}
	return files
}

func (s *Store) OpenPhotoSized(ctx context.Context, photo Photo, size PhotoSize) (io.ReadCloser, int64, error) {
	return s.openSized(ctx, photo.fileName, size, func() (io.ReadCloser, int64, error) { return s.OpenPhoto(ctx, photo) })
}

func (s *Store) OpenDocumentThumb(ctx context.Context, document CaseDocument) (io.ReadCloser, int64, error) {
	if document.planFile != "" {
		document = CaseDocument{fileName: document.planFile}
	} else if !strings.HasPrefix(document.ContentType, "image/") {
		return nil, 0, ErrNoThumbnail
	}
	return s.openSized(ctx, document.fileName, ThumbSize, func() (io.ReadCloser, int64, error) { return s.OpenDocument(ctx, document) })
}

func (s *Store) openSized(ctx context.Context, fileName string, photoSize PhotoSize, openOriginal func() (io.ReadCloser, int64, error)) (io.ReadCloser, int64, error) {
	reader, size, err := s.openServableBlob(ctx, photoSize.nameOf(fileName))
	if err == nil {
		return reader, size, nil
	}
	if !errors.Is(err, blob.ErrNotFound) {
		return nil, 0, fmt.Errorf("open thumbnail: %w", err)
	}
	original, _, err := openOriginal()
	if err != nil {
		return nil, 0, err
	}
	data, err := makeThumbnail(original, photoSize)
	_ = original.Close()
	if err != nil {
		return nil, 0, err
	}
	if err := s.photos.Put(ctx, photoSize.nameOf(fileName), ThumbContentType, data); err != nil {
		return nil, 0, fmt.Errorf("save thumbnail: %w", err)
	}
	return io.NopCloser(bytes.NewReader(data)), int64(len(data)), nil
}

func makeThumbnail(source io.Reader, photoSize PhotoSize) ([]byte, error) {
	data, err := io.ReadAll(io.LimitReader(source, MaxDocumentBytes))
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
	if max(bounds.Dx(), bounds.Dy()) <= photoSize.maxEdge {
		return nil, fmt.Errorf("%w: photo is already small", ErrNoThumbnail)
	}
	return encodeFitted(img, data, photoSize)
}

func encodeFitted(img image.Image, data []byte, photoSize PhotoSize) ([]byte, error) {
	bounds := img.Bounds()
	width, height := photoSize.fit(bounds.Dx(), bounds.Dy())
	fitted := image.NewRGBA(image.Rect(0, 0, width, height))
	draw.Draw(fitted, fitted.Bounds(), image.White, image.Point{}, draw.Src)
	draw.CatmullRom.Scale(fitted, fitted.Bounds(), img, bounds, draw.Over, nil)
	var out bytes.Buffer
	if err := jpeg.Encode(&out, applyOrientation(fitted, jpegOrientation(data)), &jpeg.Options{Quality: photoSize.quality}); err != nil {
		return nil, fmt.Errorf("encode thumbnail: %w", err)
	}
	return out.Bytes(), nil
}

func (size PhotoSize) fit(width, height int) (int, int) {
	longest := max(width, height, size.maxEdge)
	return max(1, width*size.maxEdge/longest), max(1, height*size.maxEdge/longest)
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
