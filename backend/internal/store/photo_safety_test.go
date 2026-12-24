package store

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/png"
	"slices"
	"testing"
)

type blankGray struct{ width, height int }

func (b blankGray) ColorModel() color.Model { return color.GrayModel }
func (b blankGray) Bounds() image.Rectangle { return image.Rect(0, 0, b.width, b.height) }
func (b blankGray) At(int, int) color.Color { return color.Gray{} }

func TestThumbnailSkipsImagesTooLargeToDecodeSafely(t *testing.T) {
	var encoded bytes.Buffer
	encoder := png.Encoder{CompressionLevel: png.BestSpeed}
	if err := encoder.Encode(&encoded, blankGray{width: 12000, height: 12000}); err != nil {
		t.Fatal(err)
	}
	if encoded.Len() > MaxPhotoBytes {
		t.Fatalf("bomb is %d bytes, larger than the upload cap", encoded.Len())
	}
	_, err := makeThumbnail(bytes.NewReader(encoded.Bytes()), ScreenSize)
	if !errors.Is(err, ErrNoThumbnail) {
		t.Fatalf("decoding a %d-byte PNG of 144 megapixels: err = %v, want ErrNoThumbnail", encoded.Len(), err)
	}
}

func TestPhotoContentMustMatchDeclaredType(t *testing.T) {
	cases := []struct {
		name        string
		contentType string
		content     string
		ok          bool
	}{
		{"jpeg", "image/jpeg", "\xff\xd8\xff\xe0 jpeg", true},
		{"png", "image/png", "\x89PNG\r\n\x1a\n png", true},
		{"webp", "image/webp", "RIFF\x00\x00\x00\x00WEBPVP8 ", true},
		{"heic", "image/heic", "\x00\x00\x00\x18ftypheic\x00\x00\x00\x00", true},
		{"html as jpeg", "image/jpeg", "<html><script>alert(1)</script>", false},
		{"svg as png", "image/png", "<svg xmlns=\"http://www.w3.org/2000/svg\"/>", false},
		{"png as jpeg", "image/jpeg", "\x89PNG\r\n\x1a\n png", false},
		{"riff without webp", "image/webp", "RIFF\x00\x00\x00\x00AVI LIST", false},
		{"empty", "image/jpeg", "", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := checkPhotoContent(tc.contentType, []byte(tc.content))
			if (err == nil) != tc.ok {
				t.Fatalf("checkPhotoContent(%q) = %v, want ok=%v", tc.contentType, err, tc.ok)
			}
			if err != nil && !errors.Is(err, ErrInvalid) {
				t.Fatalf("err = %v, want ErrInvalid", err)
			}
		})
	}
}

func TestDeletingAPhotoTakesEverySizeWithIt(t *testing.T) {
	t.Parallel()
	got := withThumbs([]string{"cases/1/a.png"})
	want := []string{"cases/1/a.png", "cases/1/a.png.thumb.jpg", "cases/1/a.png.screen.jpg"}
	if !slices.Equal(got, want) {
		t.Errorf("files to delete = %v, want %v", got, want)
	}
}
