package domain

import "testing"

func TestSiteForVendor(t *testing.T) {
	t.Parallel()
	cases := []struct{ caseName, address, client, want string }{
		{"林宅", "", "林小美", "林宅"},
		{"王先生 信義區住宅", "台北市信義區松仁路 1 號", "王大明", "信義區住宅"},
		{"陳雅婷・板橋新成屋", "", "陳雅婷", "板橋新成屋"},
		{"王大明", "台北市大安區和平東路 5 號", "王大明", "台北市大安區"},
		{"王大明", "", "王大明", ""},
		{"信義路老屋翻新", "", "", "信義路老屋翻新"},
	}
	for _, c := range cases {
		if got := SiteForVendor(c.caseName, c.address, c.client); got != c.want {
			t.Errorf("SiteForVendor(%q, %q, %q) = %q, want %q", c.caseName, c.address, c.client, got, c.want)
		}
	}
}

func TestLooksLikeSupplier(t *testing.T) {
	t.Parallel()
	for name, want := range map[string]bool{"大同磁磚": true, "冠軍建材": true, "協成五金行": true, "阿明": false, "水電阿明": false} {
		if LooksLikeSupplier(name) != want {
			t.Errorf("LooksLikeSupplier(%q) = %v", name, !want)
		}
	}
}
