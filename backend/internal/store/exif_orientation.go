package store

import (
	"bytes"
	"encoding/binary"
	"image"

	"github.com/Jyunlion/interior_design/backend/internal/photometa"
)

func jpegOrientation(data []byte) int {
	if len(data) < 4 || data[0] != 0xFF || data[1] != 0xD8 {
		return 1
	}
	for offset := 2; offset+4 <= len(data); {
		if data[offset] != 0xFF {
			return 1
		}
		marker := data[offset+1]
		length := int(binary.BigEndian.Uint16(data[offset+2 : offset+4]))
		if marker == 0xDA || length < 2 || offset+2+length > len(data) {
			return 1
		}
		segment := data[offset+4 : offset+2+length]
		if marker == 0xE1 && bytes.HasPrefix(segment, []byte("Exif\x00\x00")) {
			return photometa.Orientation(segment[6:])
		}
		offset += 2 + length
	}
	return 1
}

func applyOrientation(src image.Image, orientation int) image.Image {
	if orientation <= 1 || orientation > 8 {
		return src
	}
	bounds := src.Bounds()
	width, height := bounds.Dx(), bounds.Dy()
	swap := orientation >= 5
	outWidth, outHeight := width, height
	if swap {
		outWidth, outHeight = height, width
	}
	out := image.NewRGBA(image.Rect(0, 0, outWidth, outHeight))
	for y := range height {
		for x := range width {
			dx, dy := orientedPoint(x, y, width, height, orientation)
			out.Set(dx, dy, src.At(bounds.Min.X+x, bounds.Min.Y+y))
		}
	}
	return out
}

func orientedPoint(x, y, width, height, orientation int) (int, int) {
	switch orientation {
	case 2:
		return width - 1 - x, y
	case 3:
		return width - 1 - x, height - 1 - y
	case 4:
		return x, height - 1 - y
	case 5:
		return y, x
	case 6:
		return height - 1 - y, x
	case 7:
		return height - 1 - y, width - 1 - x
	case 8:
		return y, width - 1 - x
	default:
		return x, y
	}
}
