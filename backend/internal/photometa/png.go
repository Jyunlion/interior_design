package photometa

import (
	"bufio"
	"encoding/binary"
	"hash/crc32"
	"math"
)

var keptPNGChunks = map[string]bool{
	"IHDR": true, "PLTE": true, "tRNS": true,
	"iCCP": true, "sRGB": true, "gAMA": true, "cHRM": true, "sBIT": true, "cICP": true, "mDCV": true, "cLLI": true,
	"bKGD": true, "pHYs": true,
	"acTL": true, "fcTL": true, "fdAT": true, "IDAT": true, "IEND": true,
}

func stripPNG(out *photoWriter, in *bufio.Reader) error {
	if err := out.copyFrom(in, int64(len(pngMagic))); err != nil {
		return err
	}
	for first := true; ; first = false {
		header, err := readSome(in, 8)
		if err != nil {
			return err
		}
		length, kind := int64(binary.BigEndian.Uint32(header)), string(header[4:])
		if length > math.MaxInt32 || first != (kind == "IHDR") {
			return errBrokenOff
		}
		if kind == "IDAT" {
			if err := out.startImage(); err != nil {
				return err
			}
		}
		switch {
		case kind == "IEND":
			return writePNGChunk(out, kind, nil)
		case kind == "eXIf":
			err = orientPNG(out, in, length)
		case keptPNGChunks[kind]:
			if err = out.writeAll(header); err == nil {
				err = out.copyFrom(in, length+4)
			}
		default:
			err = skip(in, length+4)
		}
		if err != nil {
			return err
		}
	}
}

func orientPNG(out *photoWriter, in *bufio.Reader, length int64) error {
	exif, err := readMetadata(in, length)
	if err != nil {
		return err
	}
	if err := skip(in, 4); err != nil {
		return err
	}
	if orientation := exifOrientation(exif); orientation != upright {
		return writePNGChunk(out, "eXIf", orientationTIFF(orientation))
	}
	return nil
}

func writePNGChunk(out *photoWriter, kind string, data []byte) error {
	chunk := binary.BigEndian.AppendUint32(nil, uint32(len(data))) //nolint:gosec
	chunk = append(append(chunk, kind...), data...)
	return out.writeAll(binary.BigEndian.AppendUint32(chunk, crc32.ChecksumIEEE(chunk[4:])))
}
