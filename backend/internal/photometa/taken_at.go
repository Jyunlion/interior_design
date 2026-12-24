package photometa

import (
	"bytes"
	"encoding/binary"
	"time"
)

const (
	exifIFDTag    = 0x8769
	takenAtTag    = 0x9003
	takenZoneTag  = 0x9011
	asciiType     = 2
	takenAtLayout = "2006:01:02 15:04:05"
	zoneLayout    = "-07:00"
)

type tiffFile struct {
	data  []byte
	order binary.ByteOrder
}

func readTIFF(data []byte) (file tiffFile, first int) {
	if len(data) < 8 {
		return tiffFile{}, 0
	}
	switch string(data[:2]) {
	case "II":
		file = tiffFile{data, binary.LittleEndian}
	case "MM":
		file = tiffFile{data, binary.BigEndian}
	default:
		return tiffFile{}, 0
	}
	return file, int(file.order.Uint32(data[4:8]))
}

func (file tiffFile) entry(ifd int, tag uint16) []byte {
	if ifd <= 0 || ifd+2 > len(file.data) {
		return nil
	}
	for i := range int(file.order.Uint16(file.data[ifd : ifd+2])) {
		start := ifd + 2 + i*12
		if start+12 > len(file.data) {
			return nil
		}
		if entry := file.data[start : start+12]; file.order.Uint16(entry[:2]) == tag {
			return entry
		}
	}
	return nil
}

func (file tiffFile) text(ifd int, tag uint16, layout string) string {
	entry, size := file.entry(ifd, tag), len(layout)+1
	if entry == nil || file.order.Uint16(entry[2:4]) != asciiType || int(file.order.Uint32(entry[4:8])) != size {
		return ""
	}
	start := int(file.order.Uint32(entry[8:12]))
	if start+size > len(file.data) {
		return ""
	}
	value := string(file.data[start : start+size-1])
	if parsed, err := time.Parse(layout, value); err != nil || parsed.Format(layout) != value {
		return ""
	}
	return value
}

func takenAt(exif []byte) (at, zone string) {
	file, first := readTIFF(bytes.TrimPrefix(exif, exifHeader))
	pointer := file.entry(first, exifIFDTag)
	if pointer == nil {
		return "", ""
	}
	details := int(file.order.Uint32(pointer[8:12]))
	return file.text(details, takenAtTag, takenAtLayout), file.text(details, takenZoneTag, zoneLayout)
}

func (w *photoWriter) keptTIFF(exif []byte) []byte {
	orientation := exifOrientation(exif)
	if w.keepTime {
		if at, zone := takenAt(exif); at != "" {
			return takenAtTIFF(orientation, at, zone)
		}
	}
	if orientation == upright {
		return nil
	}
	return orientationTIFF(orientation)
}

func takenAtTIFF(orientation int, at, zone string) []byte {
	const detailsAt = 8 + 2 + 2*12 + 4
	order := binary.BigEndian
	entry := func(tiff []byte, tag, kind uint16, count, value uint32) []byte {
		return order.AppendUint32(order.AppendUint32(order.AppendUint16(order.AppendUint16(tiff, tag), kind), count), value)
	}
	tiff := []byte{'M', 'M', 0, 42, 0, 0, 0, 8, 0, 2}
	tiff = entry(tiff, orientationTag, 3, 1, uint32(orientation)<<16) //nolint:gosec
	tiff = entry(tiff, exifIFDTag, 4, 1, detailsAt)
	tiff = order.AppendUint32(tiff, 0)
	texts := []struct {
		tag   uint16
		value string
	}{{takenAtTag, at}}
	if zone != "" {
		texts = append(texts, struct {
			tag   uint16
			value string
		}{takenZoneTag, zone})
	}
	valueAt := detailsAt + 2 + len(texts)*12 + 4
	var values []byte
	tiff = order.AppendUint16(tiff, uint16(len(texts))) //nolint:gosec
	for _, text := range texts {
		tiff = entry(tiff, text.tag, asciiType, uint32(len(text.value)+1), uint32(valueAt+len(values))) //nolint:gosec
		values = append(append(values, text.value...), 0)
	}
	return append(order.AppendUint32(tiff, 0), values...)
}
