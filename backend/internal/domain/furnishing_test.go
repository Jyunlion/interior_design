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
		{"", "L 型沙發", FurnishingYes},
		{"", "沙發組", FurnishingYes},
		{"", "雙人加大床組", FurnishingYes},
		{"", "活動衣櫃", FurnishingYes},
		{"", "主臥獨立衣櫃", FurnishingYes},
		{"", "升降桌", FurnishingYes},
		{"", "餐椅 x4", FurnishingYes},
		{"", "電視櫃", FurnishingYes},
		{"", "書架", FurnishingYes},
		{"", "置物架", FurnishingYes},
		{"", "化妝鏡", FurnishingYes},
		{"", "圓形掛鏡", FurnishingYes},
		{"", "裝飾畫", FurnishingYes},
		{"", "木百葉", FurnishingYes},
		{"", "斑馬簾", FurnishingYes},
		{"", "羊毛地毯", FurnishingYes},
		{"", "釣魚燈", FurnishingYes},
		{"", "床包組", FurnishingYes},
		{"", "枕頭", FurnishingYes},
		{"", "大型植物", FurnishingYes},
		{"", "訂製沙發", FurnishingYes},
		{"", "衣櫃", FurnishingUnknown},
		{"", "系統電視櫃", FurnishingUnknown},
		{"", "系統書桌", FurnishingUnknown},
		{"", "木作床架", FurnishingUnknown},
		{"", "訂製電視櫃", FurnishingUnknown},
		{"", "懸空電視櫃", FurnishingUnknown},
		{"", "鐵件層架", FurnishingUnknown},
		{"", "浴室置物架", FurnishingUnknown},
		{"", "鏡櫃", FurnishingUnknown},
		{"", "固定書桌", FurnishingUnknown},
		{"", "窗簾盒", FurnishingUnknown},
		{"", "沙發背牆", FurnishingUnknown},
		{"系統櫃", "電視櫃", FurnishingNo},
		{"木工", "活動衣櫃", FurnishingNo},
		{"系統", "書架", FurnishingNo},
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
