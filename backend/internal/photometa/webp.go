package photometa

import (
	"bufio"
	"encoding/binary"
	"io"
)

const webpXMPFlag = 0x04

func stripWebP(out *photoWriter, in *bufio.Reader) error {
	header, err := readSome(in, 12)
	if err != nil {
		return err
	}
	if err := out.writeAll(header); err != nil {
		return err
	}
	chunks := io.LimitReader(in, int64(binary.LittleEndian.Uint32(header[4:]))-4)
	for {
		if err := stripWebPChunk(out, chunks); err != nil {
			return err
		}
	}
}

func stripWebPChunk(out *photoWriter, in io.Reader) error {
	header, err := readSome(in, 8)
	if err != nil {
		return err
	}
	kind, size := string(header[:4]), int64(binary.LittleEndian.Uint32(header[4:]))
	padding := size % 2
	switch kind {
	case "VP8X":
		err = copyWebPFeatures(out, in, header, size)
	case "VP8 ", "VP8L", "ALPH", "ANMF":
		if err = out.startImage(); err == nil {
			err = copyWebPChunk(out, in, header, size)
		}
	case "ICCP", "ANIM":
		err = copyWebPChunk(out, in, header, size)
	case "EXIF":
		err = blankWebPExif(out, in, header, size)
	default:
		if err = skip(in, size); err == nil {
			err = out.writeAll([]byte("JUNK"), header[4:])
		}
		if err == nil {
			err = out.writeZeros(size)
		}
	}
	if err != nil || padding == 0 {
		return err
	}
	if err := out.writeZeros(1); err != nil {
		return err
	}
	return skip(in, 1)
}

func copyWebPChunk(out *photoWriter, in io.Reader, header []byte, size int64) error {
	if err := out.writeAll(header); err != nil {
		return err
	}
	return out.copyFrom(in, size)
}

func copyWebPFeatures(out *photoWriter, in io.Reader, header []byte, size int64) error {
	if size != 10 {
		return errBrokenOff
	}
	features, err := readSome(in, size)
	if err != nil {
		return err
	}
	features[0] &^= webpXMPFlag
	return out.writeAll(header, features)
}

func blankWebPExif(out *photoWriter, in io.Reader, header []byte, size int64) error {
	exif, err := readMetadata(in, size)
	if err != nil {
		return err
	}
	blank := out.keptTIFF(exif)
	if blank == nil || size < int64(len(blank)) {
		blank = orientationTIFF(exifOrientation(exif))
	}
	if size < int64(len(blank)) {
		blank = nil
	}
	if err := out.writeAll(header, blank); err != nil {
		return err
	}
	return out.writeZeros(size - int64(len(blank)))
}
