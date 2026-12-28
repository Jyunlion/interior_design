package domain

import "testing"

func TestFurnishingFitTellsLooseFurnitureFromTheHardRenovation(t *testing.T) {
	for _, tc := range []struct {
		trade, name string
		want        FurnishingFit
	}{
		{"", "沙發", FurnishingYes},
		{"", "三人沙發（L 型）", FurnishingYes},
		{"", "客廳 沙發", FurnishingYes},
		{"", "單椅 2", FurnishingYes},
		{"", "書桌", FurnishingYes},
		{"", "遮光窗簾", FurnishingYes},
		{"", "餐廳吊燈", FurnishingYes},
		{"軟裝", "手作陶盤", FurnishingYes},
		{"窗簾", "主臥", FurnishingYes},
		{"家具工程", "收納箱", FurnishingYes},
		{"燈具", "餐廳吊燈", FurnishingYes},
		{"水電", "落地燈", FurnishingYes},
		{"燈具", "崁燈", FurnishingNo},
		{"水電", "插座", FurnishingNo},
		{"木作", "床架", FurnishingNo},
		{"系統家具", "書桌", FurnishingNo},
		{"泥作", "地磚", FurnishingNo},
		{"", "地磚", FurnishingUnknown},
		{"", "冰箱", FurnishingUnknown},
		{"", "檯面", FurnishingUnknown},
	} {
		if got := FurnishingFitOf(tc.trade, tc.name); got != tc.want {
			t.Errorf("FurnishingFitOf(%q, %q) = %s, want %s", tc.trade, tc.name, got, tc.want)
		}
	}
}

func TestFurnishingTradeSendsCurtainsToTheCurtainCrew(t *testing.T) {
	for name, want := range map[string]string{"窗簾": "窗簾", "調光簾": "窗簾", "沙發": "軟裝", "吊燈": "軟裝"} {
		if got := FurnishingTradeOf(name); got != want {
			t.Errorf("FurnishingTradeOf(%q) = %q, want %q", name, got, want)
		}
	}
}
