package photometa

import "bytes"

const (
	upright        = 1
	orientationTag = 0x0112
)

var exifHeader = []byte("Exif\x00\x00")

func Orientation(tiff []byte) int {
	file, first := readTIFF(tiff)
	if entry := file.entry(first, orientationTag); entry != nil {
		if value := int(file.order.Uint16(entry[8:10])); value >= 1 && value <= 8 {
			return value
		}
	}
	return upright
}

func exifOrientation(exif []byte) int {
	return Orientation(bytes.TrimPrefix(exif, exifHeader))
}

func orientationTIFF(orientation int) []byte {
	return []byte{
		'M', 'M', 0, 42, 0, 0, 0, 8,
		0, 1,
		0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, byte(orientation), 0, 0, //nolint:gosec
		0, 0, 0, 0,
	}
}
