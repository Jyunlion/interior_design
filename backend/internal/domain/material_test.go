package domain

import "testing"

func TestMaterialKeyIgnoresTypingDifferences(t *testing.T) {
	want := MaterialKey("地磚", "冠軍 60x60 霧面灰 A01")
	for _, same := range [][2]string{
		{" 地磚 ", "冠軍60x60霧面灰A01"},
		{"地磚", "冠軍　６０Ｘ６０　霧面灰 a01"},
		{"地磚", "冠軍 60×60 霧面灰 A01"},
		{"地磚", "冠軍 60*60 霧面灰 A01"},
	} {
		if got := MaterialKey(same[0], same[1]); got != want {
			t.Errorf("MaterialKey(%q, %q) = %q, want %q", same[0], same[1], got, want)
		}
	}
	for _, other := range [][2]string{
		{"地磚", "冠軍 60x60 霧面灰 A02"},
		{"壁磚", "冠軍 60x60 霧面灰 A01"},
		{"地磚冠軍", "60x60 霧面灰 A01"},
	} {
		if MaterialKey(other[0], other[1]) == want {
			t.Errorf("MaterialKey(%q, %q) should differ", other[0], other[1])
		}
	}
}
