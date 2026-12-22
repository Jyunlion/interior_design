package store

import (
	"bytes"
	"fmt"
	"image"
	"image/jpeg"
	"log/slog"

	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

const (
	reviewMaxPDFBytes   = 10 << 20
	reviewMaxImageBytes = 4 << 20
	reviewMaxEdge       = 2576
	reviewJPEGQuality   = 90
)

func prepareReviewFile(contentType string, data []byte) (string, []byte, error) {
	if contentType == "application/pdf" {
		if len(data) > reviewMaxPDFBytes {
			return "", nil, fmt.Errorf("%w: drawing PDF is larger than 10 MB", ErrInvalid)
		}
		return contentType, data, nil
	}
	if err := checkDecodedSize(data); err != nil {
		return "", nil, unreadableReviewImage(err)
	}
	config, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return "", nil, unreadableReviewImage(err)
	}
	orientation := jpegOrientation(data)
	if len(data) <= reviewMaxImageBytes && max(config.Width, config.Height) <= reviewMaxEdge && orientation <= 1 {
		return contentType, data, nil
	}
	resized, err := shrinkForReview(data, orientation)
	if err != nil {
		return "", nil, unreadableReviewImage(err)
	}
	return "image/jpeg", resized, nil
}

func unreadableReviewImage(err error) error {
	slog.Warn("prepare drawing for review", "error", err)
	return fmt.Errorf("%w: drawing image cannot be prepared for review", ErrInvalid)
}

func shrinkForReview(data []byte, orientation int) ([]byte, error) {
	thumbnailing.Lock()
	defer thumbnailing.Unlock()
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	bounds := img.Bounds()
	width, height := bounds.Dx(), bounds.Dy()
	if longest := max(width, height); longest > reviewMaxEdge {
		width, height = max(1, width*reviewMaxEdge/longest), max(1, height*reviewMaxEdge/longest)
	}
	canvas := image.NewRGBA(image.Rect(0, 0, width, height))
	draw.Draw(canvas, canvas.Bounds(), image.White, image.Point{}, draw.Src)
	draw.CatmullRom.Scale(canvas, canvas.Bounds(), img, bounds, draw.Over, nil)
	var out bytes.Buffer
	if err := jpeg.Encode(&out, applyOrientation(canvas, orientation), &jpeg.Options{Quality: reviewJPEGQuality}); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}
