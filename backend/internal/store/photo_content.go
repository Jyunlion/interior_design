package store

import (
	"bytes"
	"fmt"
)

func checkPhotoContent(contentType string, content []byte) error {
	if !photoContentMatches(contentType, content) {
		return fmt.Errorf("%w: photo content does not match its type", ErrInvalid)
	}
	return nil
}

func checkDocumentContent(contentType string, content []byte) error {
	matches := photoContentMatches(contentType, content)
	if contentType == "application/pdf" {
		matches = bytes.HasPrefix(content, []byte("%PDF-"))
	}
	if !matches {
		return fmt.Errorf("%w: document content does not match its type", ErrInvalid)
	}
	return nil
}

func photoContentMatches(contentType string, content []byte) bool {
	switch contentType {
	case "image/jpeg":
		return bytes.HasPrefix(content, []byte("\xff\xd8\xff"))
	case "image/png":
		return bytes.HasPrefix(content, []byte("\x89PNG\r\n\x1a\n"))
	case "image/webp":
		return len(content) >= 12 && bytes.HasPrefix(content, []byte("RIFF")) && string(content[8:12]) == "WEBP"
	case "image/heic":
		return len(content) >= 12 && string(content[4:8]) == "ftyp"
	default:
		return false
	}
}
