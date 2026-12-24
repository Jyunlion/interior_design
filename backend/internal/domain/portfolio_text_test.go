package domain

import "testing"

func TestIsDistrict(t *testing.T) {
	for text, want := range map[string]bool{
		"": true, "信義區": true, "台北市信義區": true, "台北市": true, "台北": true, "台北信義區": true, "高雄市路竹區": true, "宜蘭縣礁溪鄉": true,
		"中山路": false, "台北市信義區松仁路": false, "信義區松仁路58號": false, "松仁路": false, "Taipei": false, "五樓": false,
	} {
		if got := IsDistrict(text); got != want {
			t.Errorf("IsDistrict(%q) = %v, want %v", text, got, want)
		}
	}
}

func TestDistrictOf(t *testing.T) {
	for address, want := range map[string]string{
		"台北市信義區松仁路 58 號 8 樓": "台北市信義區", "110台北市信義區松仁路58號": "台北市信義區", "松仁路58號": "", "": "",
	} {
		if got := DistrictOf(address); got != want {
			t.Errorf("DistrictOf(%q) = %q, want %q", address, got, want)
		}
	}
}

func TestClientIdentityRevealedBy(t *testing.T) {
	identity := ClientIdentity{CaseName: "陳宅", Address: "台北市信義區松仁路58號8樓", ClientName: "陳美玲", ClientPhone: "0922-111-333"}
	for text, want := range map[string]bool{
		"信義區 28 坪北歐宅": false, "把光留給客廳": false, "陳設簡單的家": false,
		"信義陳宅": true, "陳公館": true, "陳小姐的廚房": true, "陳 美玲的家": true, "松仁路58號": true, "電話 0922111333": true,
	} {
		if got := identity.RevealedBy(text); got != want {
			t.Errorf("RevealedBy(%q) = %v, want %v", text, got, want)
		}
	}
	surnameOnly := ClientIdentity{CaseName: "陳宅 信義松仁路", ClientName: "陳美玲"}
	if !surnameOnly.RevealedBy("陳宅") || surnameOnly.RevealedBy("信義老屋") {
		t.Error("the family name with 宅 names the client even when the case name says more")
	}
	plain := ClientIdentity{CaseName: "光合宅", ClientName: "陳美玲"}
	if plain.RevealedBy("光合宅") {
		t.Error("a case name without the client in it may be the title")
	}
	if !(ClientIdentity{CaseName: "王先生信義案"}).RevealedBy("王先生信義案") {
		t.Error("a case name that names a person must not be the title")
	}
}
