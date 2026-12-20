package domain

import "testing"

func TestSameTrade(t *testing.T) {
	cases := []struct {
		a, b string
		want bool
	}{
		{"水電", "水電", true},
		{" 水電 ", "水電", true},
		{"水電", "木作", false},
		{"", "", false},
		{"水電", "", false},
	}
	for _, tc := range cases {
		if got := SameTrade(tc.a, tc.b); got != tc.want {
			t.Errorf("SameTrade(%q, %q) = %v, want %v", tc.a, tc.b, got, tc.want)
		}
	}
}
