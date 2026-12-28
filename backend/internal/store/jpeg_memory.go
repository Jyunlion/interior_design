package store

import (
	"bytes"
	"encoding/binary"
	"image/color"
)

const (
	maxJPEGScans            = 100
	bytesPerProgressiveCell = 5
	bytesPerConvertedPixel  = 4
)

type jpegFrame struct {
	width, height int64
	progressive   bool
	sampling      [][2]int64
}

func isJPEG(data []byte) bool {
	return bytes.HasPrefix(data, []byte{0xFF, 0xD8})
}

func jpegFrameOf(data []byte) (jpegFrame, bool) {
	for rest := data[2:]; len(rest) >= 4 && rest[0] == 0xFF; {
		marker := rest[1]
		if marker == 0xFF {
			rest = rest[1:]
			continue
		}
		length := int(binary.BigEndian.Uint16(rest[2:4]))
		if marker == 0xDA || length < 2 || length+2 > len(rest) {
			return jpegFrame{}, false
		}
		if marker >= 0xC0 && marker <= 0xC2 {
			return parsedJPEGFrame(rest[4:2+length], marker == 0xC2)
		}
		rest = rest[2+length:]
	}
	return jpegFrame{}, false
}

func parsedJPEGFrame(segment []byte, progressive bool) (jpegFrame, bool) {
	if len(segment) < 6 || len(segment) < 6+3*int(segment[5]) {
		return jpegFrame{}, false
	}
	frame := jpegFrame{
		height:      int64(binary.BigEndian.Uint16(segment[1:3])),
		width:       int64(binary.BigEndian.Uint16(segment[3:5])),
		progressive: progressive,
	}
	for i := range int(segment[5]) {
		factors := segment[7+3*i]
		frame.sampling = append(frame.sampling, [2]int64{int64(factors >> 4), int64(factors & 0x0F)})
	}
	if len(frame.sampling) == 1 {
		frame.sampling[0] = [2]int64{1, 1}
	}
	if len(frame.sampling) == 0 || frame.sampling[0][0] == 0 || frame.sampling[0][1] == 0 {
		return jpegFrame{}, false
	}
	return frame, true
}

func (frame jpegFrame) decodedBytes(model color.Model) int64 {
	across, down := 8*frame.sampling[0][0], 8*frame.sampling[0][1]
	blocks := ((frame.width + across - 1) / across) * ((frame.height + down - 1) / down)
	cells := int64(0)
	for _, factors := range frame.sampling {
		cells += blocks * 64 * factors[0] * factors[1]
	}
	if frame.progressive {
		cells *= bytesPerProgressiveCell
	}
	if model == color.RGBAModel || model == color.CMYKModel {
		cells += frame.width * frame.height * bytesPerConvertedPixel
	}
	return cells
}

func tooManyJPEGScans(data []byte) bool {
	return bytes.Count(data, []byte{0xFF, 0xDA}) > maxJPEGScans
}
