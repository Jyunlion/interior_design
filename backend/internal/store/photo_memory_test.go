package store

import (
	"bytes"
	"encoding/binary"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"runtime"
	"testing"
)

type blankPalette struct{ blankGray }

var twoColors = color.Palette{color.White, color.Black}

func (b blankPalette) ColorModel() color.Model     { return twoColors }
func (b blankPalette) ColorIndexAt(int, int) uint8 { return 0 }
func (b blankPalette) At(int, int) color.Color     { return color.White }

func allocatedBy(work func()) uint64 {
	var before, after runtime.MemStats
	runtime.ReadMemStats(&before)
	work()
	runtime.ReadMemStats(&after)
	return after.TotalAlloc - before.TotalAlloc
}

func TestScreenSizeOfAHugeSimpleImageFitsTheServer(t *testing.T) {
	var encoded bytes.Buffer
	encoder := png.Encoder{CompressionLevel: png.BestSpeed}
	if err := encoder.Encode(&encoded, blankPalette{blankGray{width: 9800, height: 9800}}); err != nil {
		t.Fatal(err)
	}
	var err error
	used := allocatedBy(func() { _, err = makeThumbnail(bytes.NewReader(encoded.Bytes()), ScreenSize) })
	if err != nil {
		t.Fatalf("a %d-byte PNG within the decode limit: %v", encoded.Len(), err)
	}
	if used > 220<<20 {
		t.Errorf("a %d-byte PNG took %d MB to resize on a 256 MB server", encoded.Len(), used>>20)
	}
}

func progressiveHeader(width, height uint16, sampling ...byte) []byte {
	components := []byte{}
	count := uint8(0)
	for _, factors := range sampling {
		count++
		components = append(components, count, factors, 0)
	}
	header := binary.BigEndian.AppendUint16([]byte{0xFF, 0xD8, 0xFF, 0xC2}, 8+3*uint16(count))
	header = append(header, 8)
	header = binary.BigEndian.AppendUint16(header, height)
	header = binary.BigEndian.AppendUint16(header, width)
	header = append(header, count)
	header = append(header, components...)
	return append(header, 0xFF, 0xDA, 0, 2)
}

func TestProgressiveJPEGsCountTheirCoefficients(t *testing.T) {
	cases := []struct {
		name          string
		width, height uint16
		sampling      []byte
		fits          bool
	}{
		{"12 megapixel phone photo", 4032, 3024, []byte{0x22, 0x11, 0x11}, true},
		{"31 megapixels", 6400, 4900, []byte{0x22, 0x11, 0x11}, false},
		{"24 megapixels at full colour", 6000, 4000, []byte{0x11, 0x11, 0x11}, false},
		{"grey 60 megapixels", 10000, 6000, []byte{0x11}, false},
	}
	for _, tc := range cases {
		err := checkDecodedSize(progressiveHeader(tc.width, tc.height, tc.sampling...))
		if (err == nil) != tc.fits || (err != nil && !errors.Is(err, ErrNoThumbnail)) {
			t.Errorf("%s: err = %v, want fits %v", tc.name, err, tc.fits)
		}
	}
}

func TestJPEGsWithEndlessScansAreNotDecoded(t *testing.T) {
	photo := progressiveHeader(4032, 3024, 0x22, 0x11, 0x11)
	endless := append(photo, bytes.Repeat([]byte{0xFF, 0xDA, 0, 2}, 5000)...)
	if err := checkDecodedSize(endless); !errors.Is(err, ErrNoThumbnail) {
		t.Errorf("a JPEG with 5000 scans: err = %v, want ErrNoThumbnail", err)
	}
}

func TestShrinkingInTwoStepsKeepsThePicture(t *testing.T) {
	source := image.NewRGBA(image.Rect(0, 0, 4000, 3000))
	for y := range 3000 {
		for x := range 4000 {
			source.SetRGBA(x, y, color.RGBA{R: uint8(x * 255 / 3999), G: uint8(y * 255 / 2999), B: 90, A: 255})
		}
	}
	var encoded bytes.Buffer
	if err := jpeg.Encode(&encoded, source, &jpeg.Options{Quality: 95}); err != nil {
		t.Fatal(err)
	}
	shrunk, err := makeThumbnail(&encoded, ScreenSize)
	if err != nil {
		t.Fatal(err)
	}
	got, err := jpeg.Decode(bytes.NewReader(shrunk))
	if err != nil {
		t.Fatal(err)
	}
	if got.Bounds().Dx() != 1280 || got.Bounds().Dy() != 960 {
		t.Fatalf("size = %v, want 1280x960", got.Bounds())
	}
	for _, at := range []image.Point{{5, 5}, {640, 480}, {1274, 954}, {200, 900}} {
		red, green, _, _ := got.At(at.X, at.Y).RGBA()
		wantRed, wantGreen := at.X*255/1279, at.Y*255/959
		if difference(int(red>>8), wantRed) > 6 || difference(int(green>>8), wantGreen) > 6 {
			t.Errorf("pixel %v = %d,%d, want about %d,%d", at, red>>8, green>>8, wantRed, wantGreen)
		}
	}
}

func difference(a, b int) int {
	return max(a-b, b-a)
}
