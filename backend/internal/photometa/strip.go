package photometa

import (
	"bufio"
	"bytes"
	"errors"
	"io"
)

var ErrUnreadable = errors.New("photo cannot be read, so its metadata cannot be removed")

const (
	bufferBytes      = 64 << 10
	maxMetadataBytes = 64 << 10
)

var (
	jpegMagic = []byte("\xff\xd8\xff")
	pngMagic  = []byte("\x89PNG\r\n\x1a\n")
)

func Strip(dst io.Writer, src io.Reader) error {
	return strip(dst, src, false)
}

func StripKeepingTime(dst io.Writer, src io.Reader) error {
	return strip(dst, src, true)
}

func strip(dst io.Writer, src io.Reader, keepTime bool) error {
	source := &sourceReader{reader: src}
	in := bufio.NewReaderSize(source, bufferBytes)
	out := &photoWriter{dst: bufio.NewWriterSize(dst, bufferBytes), keepTime: keepTime}
	err := stripperFor(in)(out, in)
	switch {
	case source.err != nil:
		return source.err
	case out.err != nil:
		return out.err
	case !out.started:
		return ErrUnreadable
	case err != nil && !errors.Is(err, errBrokenOff):
		return err
	}
	return out.dst.Flush()
}

var errBrokenOff = errors.New("photo breaks off")

type stripper func(out *photoWriter, in *bufio.Reader) error

func stripperFor(in *bufio.Reader) stripper {
	magic, _ := in.Peek(12)
	switch {
	case bytes.HasPrefix(magic, jpegMagic):
		return stripJPEG
	case bytes.HasPrefix(magic, pngMagic):
		return stripPNG
	case len(magic) == 12 && string(magic[:4]) == "RIFF" && string(magic[8:]) == "WEBP":
		return stripWebP
	case len(magic) == 12 && string(magic[4:8]) == "ftyp":
		return stripHEIC
	default:
		return func(*photoWriter, *bufio.Reader) error { return errBrokenOff }
	}
}

type sourceReader struct {
	reader io.Reader
	err    error
}

func (s *sourceReader) Read(p []byte) (int, error) {
	n, err := s.reader.Read(p)
	if err != nil && !errors.Is(err, io.EOF) {
		s.err = err
	}
	return n, err
}

type photoWriter struct {
	dst     *bufio.Writer
	head    bytes.Buffer
	started bool
	err     error

	keepTime bool
}

func (w *photoWriter) Write(p []byte) (int, error) {
	if !w.started {
		return w.head.Write(p)
	}
	n, err := w.dst.Write(p)
	if err != nil {
		w.err = err
	}
	return n, err
}

func (w *photoWriter) startImage() error {
	if w.started {
		return nil
	}
	w.started = true
	_, err := w.Write(w.head.Bytes())
	w.head = bytes.Buffer{}
	return err
}

func (w *photoWriter) writeAll(parts ...[]byte) error {
	for _, part := range parts {
		if _, err := w.Write(part); err != nil {
			return err
		}
	}
	return nil
}

func (w *photoWriter) copyFrom(in io.Reader, size int64) error {
	return copyExactly(w, in, size)
}

func (w *photoWriter) writeZeros(size int64) error {
	return w.copyFrom(zeros{}, size)
}

type zeros struct{}

func (zeros) Read(p []byte) (int, error) {
	clear(p)
	return len(p), nil
}

func brokenOff(err error) error {
	if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
		return errBrokenOff
	}
	return err
}

func readSome(in io.Reader, size int64) ([]byte, error) {
	data, err := io.ReadAll(io.LimitReader(in, size))
	if err == nil && int64(len(data)) < size {
		err = errBrokenOff
	}
	return data, err
}

func copyExactly(dst io.Writer, src io.Reader, size int64) error {
	_, err := io.CopyN(dst, src, size)
	return brokenOff(err)
}

func skip(in io.Reader, size int64) error {
	return copyExactly(io.Discard, in, size)
}

func readMetadata(in io.Reader, size int64) ([]byte, error) {
	kept := min(size, maxMetadataBytes)
	data, err := readSome(in, kept)
	if err != nil {
		return nil, err
	}
	return data, skip(in, size-kept)
}
