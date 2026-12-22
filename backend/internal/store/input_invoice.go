package store

import (
	"fmt"
	"regexp"
	"strings"
	"unicode"
)

var inputInvoicePattern = regexp.MustCompile(`^[A-Z]{2}[0-9]{8}$`)

func normalizeInputInvoiceNo(invoiceNo string) (string, error) {
	compact := strings.Map(compactInvoiceRune, invoiceNo)
	if compact == "" {
		return "", nil
	}
	if !inputInvoicePattern.MatchString(compact) {
		return "", fmt.Errorf("%w: input invoice number must be 2 letters and 8 digits", ErrInvalid)
	}
	return compact[:2] + "-" + compact[2:], nil
}

func compactInvoiceRune(r rune) rune {
	if r >= '！' && r <= '～' {
		r -= '！' - '!'
	}
	if unicode.IsSpace(r) || r == '-' || r == '‐' || r == '–' || r == '—' {
		return -1
	}
	return unicode.ToUpper(r)
}
