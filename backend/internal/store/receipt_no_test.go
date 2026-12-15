package store

import "testing"

func TestNormalizeReceiptNoCanonicalizesUniformInvoices(t *testing.T) {
	cases := map[string]string{
		"ab12345678":        "AB-12345678",
		"  Ab-12345678 ":    "AB-12345678",
		"AB 12345678":       "AB-12345678",
		"ab－12345678":       "AB-12345678",
		"ab　12345678":       "AB-12345678",
		"AB-12345678":       "AB-12345678",
		"收據 0012":           "收據 0012",
		"ab1234567":         "ab1234567",
		"abc12345678":       "abc12345678",
		"AB-12345678, CD-1": "AB-12345678, CD-1",
		"r-2026-001":        "r-2026-001",
		"":                  "",
	}
	for input, want := range cases {
		got, err := normalizeReceiptNo(input)
		if err != nil || got != want {
			t.Errorf("normalizeReceiptNo(%q) = %q, %v; want %q", input, got, err, want)
		}
	}
}
