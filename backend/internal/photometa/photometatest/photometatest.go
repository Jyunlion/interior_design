package photometatest

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"hash/crc32"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
)

const (
	Place       = "GPS 25.0330N 121.5654E"
	Profile     = "studio colour profile"
	Orientation = 6
)

type Sample struct {
	ContentType string
	Data        []byte
}

func Samples() []Sample {
	return []Sample{
		{"image/jpeg", JPEG(120, 80)},
		{"image/png", PNG(120, 80)},
		{"image/webp", WebP()},
		{"image/heic", HEIC()},
	}
}

func EXIF(orientation uint16) []byte {
	order := binary.LittleEndian
	tiff := append([]byte("II"), 42, 0, 8, 0, 0, 0, 2, 0)
	tiff = order.AppendUint16(tiff, 0x010F)
	tiff = order.AppendUint16(tiff, 2)
	tiff = order.AppendUint32(tiff, uint32(len(Place)))
	tiff = order.AppendUint32(tiff, 38)
	tiff = order.AppendUint16(tiff, 0x0112)
	tiff = order.AppendUint16(tiff, 3)
	tiff = order.AppendUint32(tiff, 1)
	tiff = order.AppendUint16(tiff, orientation)
	tiff = append(tiff, 0, 0, 0, 0, 0, 0)
	return append(tiff, Place...)
}

func EXIFTakenAt(at, zone string) []byte {
	order := binary.LittleEndian
	entry := func(tiff []byte, tag, kind uint16, count, value int) []byte {
		return order.AppendUint32(order.AppendUint32(order.AppendUint16(order.AppendUint16(tiff, tag), kind), uint32(count)), uint32(value)) //nolint:gosec
	}
	tiff := append([]byte("II"), 42, 0, 8, 0, 0, 0, 3, 0)
	const detailsAt = 8 + 2 + 3*12 + 4
	const valuesAt = detailsAt + 2 + 2*12 + 4
	tiff = entry(tiff, 0x010F, 2, len(Place), valuesAt)
	tiff = entry(tiff, 0x0112, 3, 1, Orientation)
	tiff = entry(tiff, 0x8769, 4, 1, detailsAt)
	tiff = append(tiff, 0, 0, 0, 0, 2, 0)
	tiff = entry(tiff, 0x9003, 2, len(at)+1, valuesAt+len(Place))
	tiff = entry(tiff, 0x9011, 2, len(zone)+1, valuesAt+len(Place)+len(at)+1)
	return append(append(tiff, 0, 0, 0, 0), Place+at+"\x00"+zone+"\x00"...)
}

func JPEGTakenAt(at, zone string) []byte {
	plain := PlainJPEG(40, 30)
	return bytes.Join([][]byte{plain[:2], JPEGSegment(0xE1, "Exif\x00\x00"+string(EXIFTakenAt(at, zone))), plain[2:]}, nil)
}

func drawn(width, height int) image.Image {
	img := image.NewNRGBA(image.Rect(0, 0, width, height))
	for y := range height {
		for x := range width {
			img.Set(x, y, color.NRGBA{R: uint8(x * 255 / width), G: uint8(y * 255 / height), B: uint8(x * y), A: 255}) //nolint:gosec
		}
	}
	return img
}

func PlainJPEG(width, height int) []byte {
	var encoded bytes.Buffer
	if err := jpeg.Encode(&encoded, drawn(width, height), &jpeg.Options{Quality: 95}); err != nil {
		panic(err)
	}
	return encoded.Bytes()
}

func JPEG(width, height int) []byte {
	return WithJPEGMetadata(PlainJPEG(width, height), Orientation)
}

func JPEGWithComment(comment string) []byte {
	photo := JPEG(4, 3)
	return bytes.Join([][]byte{photo[:2], JPEGSegment(0xFE, comment), photo[2:]}, nil)
}

func WithJPEGMetadata(plain []byte, orientation uint16) []byte {
	out := bytes.Clone(plain[:2])
	out = append(out, JPEGSegment(0xE0, "JFIF\x00\x01\x02\x00\x00\x01\x00\x01\x01\x01rgb")...)
	out = append(out, JPEGSegment(0xE1, "Exif\x00\x00"+string(EXIF(orientation)))...)
	out = append(out, JPEGSegment(0xE1, "http://ns.adobe.com/xap/1.0/\x00<x:xmpmeta>"+Place+"</x:xmpmeta>")...)
	out = append(out, JPEGSegment(0xE2, "ICC_PROFILE\x00\x01\x01"+Profile)...)
	out = append(out, JPEGSegment(0xE2, "MPF\x00"+Place)...)
	out = append(out, JPEGSegment(0xED, "Photoshop 3.0\x008BIM"+Place)...)
	out = append(out, JPEGSegment(0xFE, Place)...)
	out = append(out, plain[2:]...)
	return append(out, "\xff\xd8\xff"+Place...)
}

func JPEGSegment(marker byte, payload string) []byte {
	return append(binary.BigEndian.AppendUint16([]byte{0xFF, marker}, uint16(len(payload)+2)), payload...) //nolint:gosec
}

func PlainPNG(width, height int) []byte {
	var encoded bytes.Buffer
	if err := png.Encode(&encoded, drawn(width, height)); err != nil {
		panic(err)
	}
	return encoded.Bytes()
}

func PNG(width, height int) []byte {
	const headerEnd = 8 + 25
	plain := PlainPNG(width, height)
	out := bytes.Clone(plain[:headerEnd])
	out = append(out, PNGChunk("gAMA", "\x00\x00\xb1\x8f")...)
	out = append(out, PNGChunk("tEXt", "Comment\x00"+Place)...)
	out = append(out, PNGChunk("iTXt", "XML:com.adobe.xmp\x00\x00\x00\x00\x00"+Place)...)
	out = append(out, PNGChunk("eXIf", string(EXIF(Orientation)))...)
	out = append(out, PNGChunk("prVt", Place)...)
	out = append(out, plain[headerEnd:len(plain)-12]...)
	out = append(out, PNGChunk("tIME", "\x07\xea\x0c\x18\x08\x00\x00")...)
	out = append(out, plain[len(plain)-12:]...)
	return append(out, Place...)
}

func PNGChunk(kind, data string) []byte {
	chunk := binary.BigEndian.AppendUint32(nil, uint32(len(data))) //nolint:gosec
	chunk = append(append(chunk, kind...), data...)
	return binary.BigEndian.AppendUint32(chunk, crc32.ChecksumIEEE(chunk[4:]))
}

func WebP() []byte {
	plain, err := base64.StdEncoding.DecodeString("UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=")
	if err != nil {
		panic(err)
	}
	chunks := WebPChunk("VP8X", "\x2c\x00\x00\x00\x00\x00\x00\x00\x00\x00")
	chunks = append(chunks, WebPChunk("ICCP", Profile)...)
	chunks = append(chunks, plain[12:]...)
	chunks = append(chunks, WebPChunk("EXIF", string(EXIF(Orientation)))...)
	chunks = append(chunks, WebPChunk("XMP ", Place+"!")...)
	out := binary.LittleEndian.AppendUint32([]byte("RIFF"), uint32(4+len(chunks))) //nolint:gosec
	return append(append(append(out, "WEBP"...), chunks...), Place...)
}

func WebPChunk(kind, data string) []byte {
	chunk := append(binary.LittleEndian.AppendUint32([]byte(kind), uint32(len(data))), data...) //nolint:gosec
	if len(data)%2 == 1 {
		chunk = append(chunk, 0)
	}
	return chunk
}

func ISOBox(kind string, parts ...[]byte) []byte {
	payload := bytes.Join(parts, nil)
	return append(append(binary.BigEndian.AppendUint32(nil, uint32(8+len(payload))), kind...), payload...) //nolint:gosec
}

func HEIC() []byte {
	exif := append([]byte{0, 0, 0, 0}, EXIF(Orientation)...)
	pixels := []byte("compressed pixels")
	fileType := ISOBox("ftyp", []byte("heic\x00\x00\x00\x00mif1heic"))
	meta := func(mediaStart int) []byte {
		at := func(position int) []byte { return binary.BigEndian.AppendUint32(nil, uint32(position)) } //nolint:gosec
		item := func(id, method byte, start, length int) []byte {
			return bytes.Join([][]byte{{0, id, 0, method, 0, 0, 0, 1}, at(start), at(length)}, nil)
		}
		entry := func(id byte, kind string) []byte {
			return ISOBox("infe", []byte{2, 0, 0, 0, 0, id, 0, 0}, []byte(kind), []byte{0})
		}
		return ISOBox("meta", make([]byte, 4),
			ISOBox("hdlr", make([]byte, 8), []byte("pict"), make([]byte, 13)),
			ISOBox("pitm", []byte{0, 0, 0, 0, 0, 1}),
			ISOBox("iloc", []byte{1, 0, 0, 0, 0x44, 0, 0, 3},
				item(1, 0, mediaStart, len(pixels)), item(2, 0, mediaStart+len(pixels), len(exif)), item(3, 1, 0, len(Place))),
			ISOBox("iinf", []byte{0, 0, 0, 0, 0, 3}, entry(1, "hvc1"), entry(2, "Exif"), entry(3, "mime")),
			ISOBox("iprp", ISOBox("ipco", ISOBox("colr", []byte("prof"+Profile)))),
			ISOBox("idat", []byte(Place)),
			ISOBox("udta", []byte(Place)))
	}
	mediaStart := len(fileType) + len(meta(0)) + 8
	return bytes.Join([][]byte{fileType, meta(mediaStart), ISOBox("mdat", pixels, exif), ISOBox("mpvd", []byte(Place))}, nil)
}
