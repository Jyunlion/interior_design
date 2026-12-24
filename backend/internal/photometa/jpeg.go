package photometa

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"errors"
)

const (
	jpegSOI   = 0xD8
	jpegEOI   = 0xD9
	jpegSOS   = 0xDA
	jpegTEM   = 0x01
	jpegAPP0  = 0xE0
	jpegAPP1  = 0xE1
	jpegAPP2  = 0xE2
	jpegAPP14 = 0xEE
)

func stripJPEG(out *photoWriter, in *bufio.Reader) error {
	if err := skip(in, 2); err != nil {
		return err
	}
	if err := out.writeAll([]byte{0xFF, jpegSOI}); err != nil {
		return err
	}
	exifSeen := false
	marker, err := nextJPEGMarker(in)
	for ; err == nil; marker, err = nextJPEGMarker(in) {
		for err == nil && marker == jpegSOS {
			marker, err = copyJPEGScan(out, in)
		}
		if err != nil {
			return err
		}
		if marker == jpegEOI {
			if !out.started {
				return errBrokenOff
			}
			return out.writeAll([]byte{0xFF, jpegEOI})
		}
		if standaloneJPEGMarker(marker) {
			continue
		}
		payload, err := readJPEGSegment(in)
		if err != nil {
			return err
		}
		if marker == jpegAPP1 && !exifSeen && bytes.HasPrefix(payload, exifHeader) {
			exifSeen = true
			if err := writeJPEGOrientation(out, exifOrientation(payload)); err != nil {
				return err
			}
			continue
		}
		if kept := keptJPEGSegment(marker, payload); kept != nil {
			if err := writeJPEGSegment(out, marker, kept); err != nil {
				return err
			}
		}
	}
	return err
}

func nextJPEGMarker(in *bufio.Reader) (byte, error) {
	for {
		if err := skipPast(in, 0xFF); err != nil {
			return 0, err
		}
		marker, err := afterFill(in)
		if err != nil {
			return 0, err
		}
		if marker != 0 {
			return marker, nil
		}
	}
}

func skipPast(in *bufio.Reader, delimiter byte) error {
	for {
		_, err := in.ReadSlice(delimiter)
		if !errors.Is(err, bufio.ErrBufferFull) {
			return brokenOff(err)
		}
	}
}

func afterFill(in *bufio.Reader) (byte, error) {
	for {
		value, err := in.ReadByte()
		if err != nil || value != 0xFF {
			return value, brokenOff(err)
		}
	}
}

func standaloneJPEGMarker(marker byte) bool {
	return marker == jpegTEM || marker >= 0xD0 && marker <= jpegSOI
}

func readJPEGSegment(in *bufio.Reader) ([]byte, error) {
	length, err := readSome(in, 2)
	if err != nil {
		return nil, err
	}
	size := int64(binary.BigEndian.Uint16(length))
	if size < 2 {
		return nil, errBrokenOff
	}
	return readSome(in, size-2)
}

func writeJPEGSegment(out *photoWriter, marker byte, payload []byte) error {
	header := binary.BigEndian.AppendUint16([]byte{0xFF, marker}, uint16(len(payload)+2)) //nolint:gosec
	return out.writeAll(header, payload)
}

func writeJPEGOrientation(out *photoWriter, orientation int) error {
	if orientation == upright {
		return nil
	}
	return writeJPEGSegment(out, jpegAPP1, append(bytes.Clone(exifHeader), orientationTIFF(orientation)...))
}

func keptJPEGSegment(marker byte, payload []byte) []byte {
	switch {
	case marker >= 0xC0 && marker <= 0xCF, marker >= 0xDB && marker <= 0xDF:
		return payload
	case marker == jpegAPP0 && len(payload) >= 14 && bytes.HasPrefix(payload, []byte("JFIF\x00")):
		return append(bytes.Clone(payload[:12]), 0, 0)
	case marker == jpegAPP2 && bytes.HasPrefix(payload, []byte("ICC_PROFILE\x00")):
		return payload
	case marker == jpegAPP14 && len(payload) >= 12 && bytes.HasPrefix(payload, []byte("Adobe")):
		return payload[:12]
	default:
		return nil
	}
}

func copyJPEGScan(out *photoWriter, in *bufio.Reader) (byte, error) {
	header, err := readJPEGSegment(in)
	if err != nil {
		return 0, err
	}
	if err := writeJPEGSegment(out, jpegSOS, header); err != nil {
		return 0, err
	}
	if err := out.startImage(); err != nil {
		return 0, err
	}
	for {
		coded, err := in.ReadSlice(0xFF)
		if errors.Is(err, bufio.ErrBufferFull) {
			err = nil
		}
		ends := err == nil && coded[len(coded)-1] == 0xFF
		if ends {
			coded = coded[:len(coded)-1]
		}
		if writeErr := out.writeAll(coded); writeErr != nil {
			return 0, writeErr
		}
		if err != nil {
			return 0, brokenOff(err)
		}
		if !ends {
			continue
		}
		marker, err := afterFill(in)
		if err != nil {
			return 0, err
		}
		if marker != 0 && (marker < 0xD0 || marker > 0xD7) {
			return marker, nil
		}
		if err := out.writeAll([]byte{0xFF, marker}); err != nil {
			return 0, err
		}
	}
}
