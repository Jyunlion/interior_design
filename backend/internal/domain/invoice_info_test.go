package domain

import "testing"

func TestBusinessIDChecksumFollowsTheDivisibleByFiveRule(t *testing.T) {
	cases := map[string]bool{
		"22099131":  true,
		"04595257":  true,
		"10458575":  true,
		"10458574":  true,
		"00000005":  true,
		"22099132":  false,
		"10458573":  false,
		"1234567":   false,
		"123456789": false,
		"2209913A":  false,
		"":          false,
	}
	for id, want := range cases {
		if got := ValidBusinessID(id); got != want {
			t.Errorf("ValidBusinessID(%q) = %v, want %v", id, got, want)
		}
	}
}

func TestMobileBarcodeIsSlashAndSevenAllowedCharacters(t *testing.T) {
	cases := map[string]bool{
		"/ABC1234":  true,
		"/A.+-123":  true,
		"/abc1234":  false,
		"ABC12345":  false,
		"/ABC123":   false,
		"/ABC12345": false,
		"/ABC 123":  false,
	}
	for code, want := range cases {
		if got := ValidMobileBarcode(code); got != want {
			t.Errorf("ValidMobileBarcode(%q) = %v, want %v", code, got, want)
		}
	}
}
