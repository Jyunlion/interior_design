package store

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"io"

	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

const (
	MaxStudioLogoBytes = 5 << 20
	studioLogoMaxEdge  = 512
	studioLogoQuality  = 90
)

var studioLogoTypes = map[string]bool{"image/png": true, "image/jpeg": true, "image/webp": true}

type StudioLogo struct {
	Version string `json:"version"`
	Width   int    `json:"width"`
	Height  int    `json:"height"`
}

type StudioLogoFile struct {
	ContentType string
	Width       int
	Height      int
	Content     []byte
}

func (s *Store) GetStudioLogo(ctx context.Context) (*StudioLogo, error) {
	var logo StudioLogo
	err := s.db.QueryRowContext(ctx, `SELECT version, width, height FROM studio_logo WHERE id = 1`).
		Scan(&logo.Version, &logo.Width, &logo.Height)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get studio logo: %w", err)
	}
	return &logo, nil
}

func (s *Store) StudioLogoFile(ctx context.Context) (*StudioLogoFile, error) {
	file, err := s.studioLogoFile(ctx, `id = 1`)
	if errors.Is(err, ErrNotFound) {
		return nil, nil
	}
	return file, err
}

func (s *Store) StudioLogoFileByVersion(ctx context.Context, version string) (*StudioLogoFile, error) {
	if !isShareToken(version) {
		return nil, ErrNotFound
	}
	return s.studioLogoFile(ctx, `version = ?`, version)
}

func (s *Store) studioLogoFile(ctx context.Context, where string, args ...any) (*StudioLogoFile, error) {
	var file StudioLogoFile
	err := s.db.QueryRowContext(ctx, `SELECT content_type, width, height, content FROM studio_logo WHERE `+where, args...).
		Scan(&file.ContentType, &file.Width, &file.Height, &file.Content)
	if err != nil {
		return nil, fmt.Errorf("get studio logo file: %w", notFoundIfNoRows(err))
	}
	return &file, nil
}

func (s *Store) SaveStudioLogo(ctx context.Context, contentType string, data io.Reader) (*StudioLogo, error) {
	content, err := readStudioLogo(contentType, data)
	if err != nil {
		return nil, err
	}
	file, err := normalizeStudioLogo(content)
	if err != nil {
		return nil, err
	}
	version, err := randomToken()
	if err != nil {
		return nil, err
	}
	_, err = s.db.ExecContext(ctx,
		`INSERT INTO studio_logo (id, version, content_type, width, height, content, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version, content_type = EXCLUDED.content_type,
		   width = EXCLUDED.width, height = EXCLUDED.height, content = EXCLUDED.content, updated_at = EXCLUDED.updated_at`,
		version, file.ContentType, file.Width, file.Height, file.Content, s.timestamp())
	if err != nil {
		return nil, fmt.Errorf("save studio logo: %w", err)
	}
	return &StudioLogo{Version: version, Width: file.Width, Height: file.Height}, nil
}

func (s *Store) DeleteStudioLogo(ctx context.Context) error {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM studio_logo WHERE id = 1`); err != nil {
		return fmt.Errorf("delete studio logo: %w", err)
	}
	return nil
}

func readStudioLogo(contentType string, data io.Reader) ([]byte, error) {
	if !studioLogoTypes[contentType] {
		return nil, fmt.Errorf("%w: unsupported logo type", ErrInvalid)
	}
	content, err := io.ReadAll(io.LimitReader(data, MaxStudioLogoBytes+1))
	if err != nil {
		return nil, fmt.Errorf("read studio logo: %w", err)
	}
	if len(content) > MaxStudioLogoBytes {
		return nil, fmt.Errorf("%w: logo is larger than 5 MB", ErrInvalid)
	}
	if !photoContentMatches(contentType, content) {
		return nil, fmt.Errorf("%w: logo cannot be read", ErrInvalid)
	}
	return content, nil
}

func normalizeStudioLogo(content []byte) (*StudioLogoFile, error) {
	if err := checkDecodedSize(content); err != nil {
		return nil, fmt.Errorf("%w: logo cannot be read", ErrInvalid)
	}
	thumbnailing.Lock()
	defer thumbnailing.Unlock()
	source, _, err := image.Decode(bytes.NewReader(content))
	if err != nil {
		return nil, fmt.Errorf("%w: logo cannot be read", ErrInvalid)
	}
	bounds := source.Bounds()
	width, height := logoSize(bounds.Dx(), bounds.Dy())
	scaled := image.NewRGBA(image.Rect(0, 0, width, height))
	draw.CatmullRom.Scale(scaled, scaled.Bounds(), source, bounds, draw.Src, nil)
	return encodeStudioLogo(applyOrientation(scaled, jpegOrientation(content)), scaled.Opaque())
}

func logoSize(width, height int) (int, int) {
	longest := max(width, height)
	if longest <= studioLogoMaxEdge {
		return width, height
	}
	return max(1, width*studioLogoMaxEdge/longest), max(1, height*studioLogoMaxEdge/longest)
}

func encodeStudioLogo(logo image.Image, opaque bool) (*StudioLogoFile, error) {
	size := logo.Bounds().Size()
	file := &StudioLogoFile{ContentType: "image/png", Width: size.X, Height: size.Y}
	var asPNG bytes.Buffer
	encoder := png.Encoder{CompressionLevel: png.BestCompression}
	if err := encoder.Encode(&asPNG, logo); err != nil {
		return nil, fmt.Errorf("encode studio logo: %w", err)
	}
	file.Content = asPNG.Bytes()
	if !opaque {
		return file, nil
	}
	var asJPEG bytes.Buffer
	if err := jpeg.Encode(&asJPEG, logo, &jpeg.Options{Quality: studioLogoQuality}); err != nil {
		return nil, fmt.Errorf("encode studio logo: %w", err)
	}
	if asJPEG.Len() < asPNG.Len() {
		file.ContentType, file.Content = "image/jpeg", asJPEG.Bytes()
	}
	return file, nil
}
