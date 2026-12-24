package httpapi

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"log/slog"
	"math"
	"net/http"
	"regexp"
	"strconv"
	"sync"
)

const (
	fullBackgroundGreen    = 80
	faintestBackgroundTint = 20
)

var (
	previewBackground  = [3]int{14, 94, 87}
	coloredPreviewPath = regexp.MustCompile(`^/share-preview-([0-9a-f]{6})\.png$`)
)

type studioColorLookup func(ctx context.Context) (string, error)

type coloredPreview struct {
	mu    sync.Mutex
	color string
	body  []byte
}

func previewImagePath(color string) string {
	if color == "" {
		return "/" + sharePreviewImage
	}
	return "/share-preview-" + color[1:] + ".png"
}

func previewColorOf(urlPath string) (string, bool) {
	match := coloredPreviewPath.FindStringSubmatch(urlPath)
	if match == nil {
		return "", false
	}
	return "#" + match[1], true
}

func (s *staticSite) servePreview(w http.ResponseWriter, r *http.Request, asked string) {
	raw, err := s.root.ReadFile(sharePreviewImage)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", revalidateCacheControl)
	if body := s.previewIn(r.Context(), raw, asked); body != nil {
		raw = body
	}
	serveByContent(w, r, sharePreviewImage, raw)
}

func (s *staticSite) previewIn(ctx context.Context, raw []byte, asked string) []byte {
	current, err := s.studioColor(ctx)
	if err != nil {
		slog.Error("load studio color for share preview", "error", err)
	}
	if err != nil || current != asked {
		return nil
	}
	s.preview.mu.Lock()
	defer s.preview.mu.Unlock()
	if s.preview.color == asked {
		return s.preview.body
	}
	body, err := recolorPreview(raw, asked)
	if err != nil {
		slog.Error("recolor share preview", "error", err)
		return nil
	}
	s.preview.color, s.preview.body = asked, body
	return body
}

func recolorPreview(raw []byte, hex string) ([]byte, error) {
	value, err := strconv.ParseUint(hex[1:], 16, 32)
	if err != nil {
		return nil, fmt.Errorf("parse studio color: %w", err)
	}
	wanted := [3]int{int(value >> 16 & 255), int(value >> 8 & 255), int(value & 255)}
	source, err := png.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, fmt.Errorf("decode share preview: %w", err)
	}
	picture := image.NewRGBA(source.Bounds())
	draw.Draw(picture, picture.Bounds(), source, source.Bounds().Min, draw.Src)
	for at := 0; at < len(picture.Pix); at += 4 {
		recolorPixel(picture.Pix[at:at+3], wanted)
	}
	return encodePreview(picture)
}

func recolorPixel(pixel []uint8, wanted [3]int) {
	tint := int(pixel[1]) - int(pixel[0])
	if tint <= faintestBackgroundTint {
		return
	}
	share := min(1, float64(tint)/fullBackgroundGreen)
	for channel := range pixel {
		moved := float64(pixel[channel]) + share*float64(wanted[channel]-previewBackground[channel])
		pixel[channel] = uint8(math.Round(min(255, max(0, moved))))
	}
}

func encodePreview(picture *image.RGBA) ([]byte, error) {
	var palette color.Palette
	seen := map[color.RGBA]bool{}
	for at := 0; at < len(picture.Pix) && len(palette) <= 256; at += 4 {
		shade := color.RGBA{picture.Pix[at], picture.Pix[at+1], picture.Pix[at+2], picture.Pix[at+3]}
		if !seen[shade] {
			seen[shade] = true
			palette = append(palette, shade)
		}
	}
	var out image.Image = picture
	if len(palette) <= 256 {
		small := image.NewPaletted(picture.Bounds(), palette)
		draw.Draw(small, small.Bounds(), picture, picture.Bounds().Min, draw.Src)
		out = small
	}
	var body bytes.Buffer
	if err := png.Encode(&body, out); err != nil {
		return nil, fmt.Errorf("encode share preview: %w", err)
	}
	return body.Bytes(), nil
}
