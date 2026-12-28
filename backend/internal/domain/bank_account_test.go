package domain

import "testing"

func TestBankAccountDigits(t *testing.T) {
	for text, want := range map[string]string{" 1234-5678 9012 ": "123456789012", "０００１２３４-5678901": "00012345678901", "123456": "123456"} {
		if got, ok := BankAccountDigits(text); !ok || got != want {
			t.Errorf("BankAccountDigits(%q) = %q, %v", text, got, ok)
		}
	}
	for _, text := range []string{"", "12345", "12345678901234567", "1234-ABCD", "帳號1234567"} {
		if got, ok := BankAccountDigits(text); ok {
			t.Errorf("BankAccountDigits(%q) = %q, want refused", text, got)
		}
	}
}

func TestBankCode(t *testing.T) {
	if got, ok := BankCode(" ８２２ "); !ok || got != "822" {
		t.Errorf("BankCode = %q, %v", got, ok)
	}
	for _, text := range []string{"", "82", "8222", "中信"} {
		if _, ok := BankCode(text); ok {
			t.Errorf("BankCode(%q) accepted", text)
		}
	}
}
