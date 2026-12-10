package store

import (
	"bytes"
	"encoding/binary"
	"image"
	"image/color"
	"testing"
)

func exifJPEG(order binary.ByteOrder, orientation uint16) []byte {
	var tiff bytes.Buffer
	if order == binary.LittleEndian {
		tiff.WriteString("II")
	} else {
		tiff.WriteString("MM")
	}
	_ = binary.Write(&tiff, order, uint16(42))
	_ = binary.Write(&tiff, order, uint32(8))
	_ = binary.Write(&tiff, order, uint16(1))
	_ = binary.Write(&tiff, order, uint16(0x0112))
	_ = binary.Write(&tiff, order, uint16(3))
	_ = binary.Write(&tiff, order, uint32(1))
	_ = binary.Write(&tiff, order, orientation)
	_ = binary.Write(&tiff, order, uint16(0))
	_ = binary.Write(&tiff, order, uint32(0))
	segment := append([]byte("Exif\x00\x00"), tiff.Bytes()...)
	if len(segment) != 32 {
		panic("unexpected exif segment length")
	}
	out := []byte{0xFF, 0xD8, 0xFF, 0xE1}
	out = append(out, 0x00, 34)
	out = append(out, segment...)
	return append(out, 0xFF, 0xDA, 0x00, 0x02)
}

func TestJPEGOrientation(t *testing.T) {
	if got := jpegOrientation(exifJPEG(binary.LittleEndian, 6)); got != 6 {
		t.Errorf("little endian orientation = %d, want 6", got)
	}
	if got := jpegOrientation(exifJPEG(binary.BigEndian, 8)); got != 8 {
		t.Errorf("big endian orientation = %d, want 8", got)
	}
	for _, data := range [][]byte{nil, []byte("not a jpeg"), {0xFF, 0xD8, 0xFF, 0xDA, 0x00, 0x02}} {
		if got := jpegOrientation(data); got != 1 {
			t.Errorf("orientation of %q = %d, want 1", data, got)
		}
	}
}

func TestApplyOrientationRotatesClockwise(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 2, 1))
	left, right := color.RGBA{R: 255, A: 255}, color.RGBA{B: 255, A: 255}
	src.Set(0, 0, left)
	src.Set(1, 0, right)
	out := applyOrientation(src, 6)
	if out.Bounds().Dx() != 1 || out.Bounds().Dy() != 2 {
		t.Fatalf("bounds = %v, want 1x2", out.Bounds())
	}
	if out.At(0, 0) != left || out.At(0, 1) != right {
		t.Errorf("rotated pixels = %v %v", out.At(0, 0), out.At(0, 1))
	}
	if applyOrientation(src, 1) != image.Image(src) {
		t.Error("orientation 1 should return the image unchanged")
	}
}
