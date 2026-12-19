package store

import (
	"errors"
	"testing"
)

func TestNormalizeInputInvoiceNo(t *testing.T) {
	valid := map[string]string{
		"":               "",
		"   ":            "",
		"AB-12345678":    "AB-12345678",
		" ab 1234 5678 ": "AB-12345678",
		"ab－12345678":    "AB-12345678",
		"ＡＢ１２３４５６７８":     "AB-12345678",
		"Ab‐1234-5678":   "AB-12345678",
	}
	for raw, want := range valid {
		got, err := normalizeInputInvoiceNo(raw)
		if err != nil || got != want {
			t.Errorf("normalizeInputInvoiceNo(%q) = %q, %v; want %q", raw, got, err, want)
		}
	}
	for _, raw := range []string{"AB-1234567", "AB-123456789", "A-12345678", "ABC12345678", "12-12345678", "AB-1234567X", "收據 0012"} {
		if _, err := normalizeInputInvoiceNo(raw); !errors.Is(err, ErrInvalid) {
			t.Errorf("normalizeInputInvoiceNo(%q) error = %v, want ErrInvalid", raw, err)
		}
	}
}
