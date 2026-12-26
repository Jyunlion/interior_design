package domain

import "strings"

const (
	BankCodeDigits       = 3
	MinBankAccountDigits = 6
	MaxBankAccountDigits = 16
)

var bankAccountSeparators = strings.NewReplacer("-", "", " ", "", "–", "", "_", "")

func BankAccountDigits(text string) (string, bool) {
	digits := bankAccountSeparators.Replace(halfWidth(text))
	return digits, allDigits(digits) && len(digits) >= MinBankAccountDigits && len(digits) <= MaxBankAccountDigits
}

func BankCode(text string) (string, bool) {
	code := strings.TrimSpace(halfWidth(text))
	return code, allDigits(code) && len(code) == BankCodeDigits
}

func allDigits(text string) bool {
	return strings.Trim(text, "0123456789") == ""
}
