package domain

import "testing"

func TestCoversConcealedWork(t *testing.T) {
	t.Parallel()
	cases := []struct {
		covering, concealed string
		want                bool
	}{
		{"泥作", "防水", true},
		{"磁磚工程", "防水工程", true},
		{"泥作", "泥作", true},
		{"油漆", "防水", false},
		{"泥作", "水電", true},
		{"木作", "水電配管", true},
		{"防水/泥作", "水電", true},
		{"水電", "水電", false},
		{"燈具", "水電", false},
		{"木作師傅", "空調", true},
		{"油漆", "木作", true},
		{"水電", "木作", false},
		{"油漆", "輕隔間", true},
		{"泥作", "鋁窗", true},
		{"木作", "", false},
	}
	for _, tc := range cases {
		if got := CoversConcealedWork(tc.covering, tc.concealed); got != tc.want {
			t.Errorf("CoversConcealedWork(%q, %q) = %v, want %v", tc.covering, tc.concealed, got, tc.want)
		}
	}
}
