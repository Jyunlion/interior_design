package photometa

import (
	"bufio"
	"encoding/binary"
	"math"
	"slices"
)

const (
	maxHEICMetaBytes = 1 << 20
	maxHEICOffset    = 1 << 40
)

var (
	keptHEICMetaBoxes = map[string]bool{"hdlr": true, "pitm": true, "iloc": true, "iinf": true, "iref": true, "iprp": true, "idat": true, "grpl": true, "dinf": true}
	heicImageItems    = map[string]bool{"hvc1": true, "hev1": true, "lhv1": true, "av01": true, "avc1": true, "jpeg": true, "unci": true, "mski": true, "grid": true, "iovl": true, "iden": true, "tmap": true}
	blankHEICExif     = append([]byte{0, 0, 0, 0}, orientationTIFF(upright)...)
)

type isoBox struct {
	kind   string
	header []byte
	size   int64
}

func readISOBox(in *bufio.Reader) (isoBox, error) {
	header, err := readSome(in, 8)
	if err != nil {
		return isoBox{}, err
	}
	size := int64(binary.BigEndian.Uint32(header))
	switch size {
	case 0:
		size = math.MaxInt64
	case 1:
		large, err := readSome(in, 8)
		if err != nil {
			return isoBox{}, err
		}
		header = append(header, large...)
		value := binary.BigEndian.Uint64(large)
		if value > math.MaxInt64 {
			return isoBox{}, errBrokenOff
		}
		size = int64(value)
	}
	box := isoBox{kind: string(header[4:8]), header: header, size: size - int64(len(header))}
	if box.size < 0 {
		return isoBox{}, errBrokenOff
	}
	return box, nil
}

func stripHEIC(out *photoWriter, in *bufio.Reader) error {
	masked := &maskingWriter{out: out}
	metaSeen := false
	for {
		box, err := readISOBox(in)
		if err != nil {
			return err
		}
		switch {
		case box.kind == "ftyp":
			err = masked.copyBox(in, box)
		case box.kind == "meta" && !metaSeen:
			metaSeen = true
			err = copyHEICMeta(masked, in, box)
		case box.kind == "mdat" && !metaSeen:
			return errBrokenOff
		case box.kind == "mdat":
			if err = out.startImage(); err == nil {
				err = masked.copyBox(in, box)
			}
		default:
			err = masked.blankBox(in, box)
		}
		if err != nil {
			return err
		}
	}
}

func copyHEICMeta(masked *maskingWriter, in *bufio.Reader, box isoBox) error {
	if box.size > maxHEICMetaBytes {
		return errBrokenOff
	}
	meta, err := readSome(in, box.size)
	if err != nil {
		return err
	}
	start := masked.position + int64(len(box.header))
	secrets, ok := cleanHEICMeta(meta, start)
	if !ok {
		return errBrokenOff
	}
	masked.masks = secrets
	return masked.writeAll(box.header, meta)
}

func cleanHEICMeta(meta []byte, start int64) ([]mask, bool) {
	boxes := &fields{data: meta}
	boxes.uint(4)
	images := map[uint64]bool{}
	var located []byte
	inside, outside := span{}, span{start: start + int64(len(meta)), end: math.MaxInt64}
	for !boxes.empty() {
		size := boxes.uint(4)
		kind := string(boxes.take(4))
		if boxes.broken || size < 8 {
			return nil, false
		}
		payloadStart := boxes.offset
		payload := boxes.take(size - 8)
		switch {
		case !keptHEICMetaBoxes[kind]:
			clear(payload)
			copy(meta[payloadStart-4:], "free")
		case kind == "iinf":
			images = heicImageIDs(payload)
		case kind == "iloc":
			located = payload
		case kind == "idat":
			inside.start = start + int64(payloadStart) //nolint:gosec
			inside.end = inside.start + int64(len(payload))
		}
	}
	if boxes.broken || len(images) == 0 || located == nil {
		return nil, false
	}
	return heicSecrets(located, images, []span{outside, inside})
}

func heicImageIDs(payload []byte) map[uint64]bool {
	images := map[uint64]bool{}
	info := &fields{data: payload}
	if version := info.uint(4) >> 24; version == 0 {
		info.uint(2)
	} else {
		info.uint(4)
	}
	for !info.empty() {
		size := info.uint(4)
		kind := string(info.take(4))
		if info.broken || size < 8 {
			break
		}
		entry := &fields{data: info.take(size - 8)}
		idBytes := uint64(2)
		version := entry.uint(4) >> 24
		if kind != "infe" || version < 2 {
			continue
		}
		if version > 2 {
			idBytes = 4
		}
		id := entry.uint(idBytes)
		entry.uint(2)
		if heicImageItems[string(entry.take(4))] {
			images[id] = true
		}
	}
	return images
}

func heicSecrets(located []byte, images map[uint64]bool, places []span) ([]mask, bool) {
	list := &fields{data: located}
	version := list.uint(4) >> 24
	sizes := list.uint(2)
	offsetBytes, lengthBytes, baseBytes, indexBytes := sizes>>12, sizes>>8&15, sizes>>4&15, sizes&15
	idBytes := uint64(2)
	if version == 2 {
		idBytes = 4
	}
	if version == 0 {
		indexBytes = 0
	}
	if version > 2 || offsetBytes > 8 || lengthBytes > 8 || baseBytes > 8 || indexBytes > 8 {
		return nil, false
	}
	var secrets []mask
	for range list.uint(idBytes) {
		image := images[list.uint(idBytes)]
		method := uint64(0)
		if version > 0 {
			method = list.uint(2) & 15
		}
		list.uint(2)
		base := list.uint(baseBytes)
		if base > maxHEICOffset {
			return nil, false
		}
		extents := list.uint(2)
		if image {
			list.take(extents * (indexBytes + offsetBytes + lengthBytes))
			extents = 0
		}
		for i := range extents {
			list.uint(indexBytes)
			offset, length := list.uint(offsetBytes), list.uint(lengthBytes)
			if list.broken {
				return nil, false
			}
			secret, ok := heicSecret(base+offset, length, method, places)
			if !ok {
				return nil, false
			}
			if i == 0 && length >= uint64(len(blankHEICExif)) {
				secret.fill = blankHEICExif
			}
			secrets = append(secrets, secret)
		}
		if list.broken {
			return nil, false
		}
	}
	return mergedMasks(secrets), !list.broken
}

func heicSecret(offset, length, method uint64, places []span) (mask, bool) {
	if length == 0 || offset > maxHEICOffset || length > maxHEICOffset || method >= uint64(len(places)) {
		return mask{}, false
	}
	secret := span{start: int64(offset), end: int64(offset + length)}
	place := places[method]
	if method == 1 {
		secret.start += place.start
		secret.end += place.start
	}
	return mask{span: secret}, secret.start >= place.start && secret.end <= place.end
}

type span struct {
	start, end int64
}

type mask struct {
	span
	fill []byte
}

func mergedMasks(masks []mask) []mask {
	slices.SortFunc(masks, func(a, b mask) int { return int(a.start - b.start) })
	merged := masks[:0]
	for _, next := range masks {
		if last := len(merged) - 1; last >= 0 && next.start < merged[last].end {
			merged[last].end = max(merged[last].end, next.end)
			merged[last].fill = nil
			continue
		}
		merged = append(merged, next)
	}
	return merged
}

type maskingWriter struct {
	out      *photoWriter
	position int64
	masks    []mask
}

func (w *maskingWriter) Write(p []byte) (int, error) {
	written := 0
	for len(p) > 0 {
		part, hidden := w.nextPart(p)
		if err := w.out.writeAll(hidden); err != nil {
			return written, err
		}
		p = p[part:]
		w.position += int64(part)
		written += part
	}
	return written, nil
}

func (w *maskingWriter) nextPart(p []byte) (int, []byte) {
	for len(w.masks) > 0 && w.masks[0].end <= w.position {
		w.masks = w.masks[1:]
	}
	if len(w.masks) == 0 {
		return len(p), p
	}
	current := w.masks[0]
	if w.position < current.start {
		size := int(min(int64(len(p)), current.start-w.position))
		return size, p[:size]
	}
	hidden := make([]byte, min(int64(len(p)), current.end-w.position))
	if done := w.position - current.start; done < int64(len(current.fill)) {
		copy(hidden, current.fill[done:])
	}
	return len(hidden), hidden
}

func (w *maskingWriter) writeAll(parts ...[]byte) error {
	for _, part := range parts {
		if _, err := w.Write(part); err != nil {
			return err
		}
	}
	return nil
}

func (w *maskingWriter) copyBox(in *bufio.Reader, box isoBox) error {
	if err := w.writeAll(box.header); err != nil {
		return err
	}
	return copyExactly(w, in, box.size)
}

func (w *maskingWriter) blankBox(in *bufio.Reader, box isoBox) error {
	copy(box.header[4:8], "free")
	if err := w.writeAll(box.header); err != nil {
		return err
	}
	if err := skip(in, box.size); err != nil {
		return err
	}
	return copyExactly(w, zeros{}, box.size)
}

type fields struct {
	data   []byte
	offset uint64
	broken bool
}

func (f *fields) empty() bool {
	return f.broken || f.offset >= uint64(len(f.data))
}

func (f *fields) take(size uint64) []byte {
	if f.broken || size > uint64(len(f.data))-f.offset {
		f.broken = true
		return nil
	}
	taken := f.data[f.offset : f.offset+size]
	f.offset += size
	return taken
}

func (f *fields) uint(size uint64) uint64 {
	var value uint64
	for _, part := range f.take(size) {
		value = value<<8 | uint64(part)
	}
	return value
}
