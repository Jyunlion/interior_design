package store

import (
	"fmt"
	"strings"
)

const (
	maxSignerNameRunes   = 40
	maxRejectReasonRunes = 500
)

func signerName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", fmt.Errorf("%w: name is required", ErrInvalid)
	}
	if tooLong(name, maxSignerNameRunes) {
		return "", fmt.Errorf("%w: name is too long", ErrInvalid)
	}
	return name, nil
}
