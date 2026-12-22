package domain

import "testing"

func TestAgreedDesignEndOf(t *testing.T) {
	base := DesignDaysTerms{Days: 30, SignedOn: "2026-12-10", FirstSignedOn: "2026-12-10"}
	standard := base
	standard.Terms = DefaultDesignTerms
	with := func(terms DesignDaysTerms, feeOn string) DesignDaysTerms {
		terms.FirstFeeOn = feeOn
		return terms
	}
	tests := []struct {
		name  string
		terms DesignDaysTerms
		want  AgreedDesignEnd
		ok    bool
	}{
		{"own terms count from signing", with(base, "2026-12-15"), AgreedDesignEnd{30, "2026-12-10", "2027-01-09", DesignDaysFromSigning, false}, true},
		{"standard terms wait for the first fee", standard, AgreedDesignEnd{30, "2026-12-10", "2027-01-09", DesignDaysAwaitingFirstFee, true}, true},
		{"standard terms count from the first fee", with(standard, "2026-12-15"), AgreedDesignEnd{30, "2026-12-15", "2027-01-14", DesignDaysFromFirstFee, true}, true},
		{"a fee paid before signing counts from signing", with(standard, "2026-12-01"), AgreedDesignEnd{30, "2026-12-10", "2027-01-09", DesignDaysFromSigning, true}, true},
		{"no agreed days", DesignDaysTerms{SignedOn: "2026-12-10"}, AgreedDesignEnd{}, false},
		{"not signed", DesignDaysTerms{Days: 30}, AgreedDesignEnd{}, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got, ok := AgreedDesignEndOf(tt.terms); got != tt.want || ok != tt.ok {
				t.Fatalf("AgreedDesignEndOf = %+v/%v, want %+v/%v", got, ok, tt.want, tt.ok)
			}
		})
	}
}
