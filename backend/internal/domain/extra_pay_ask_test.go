package domain

import "testing"

func TestExtraPayAskInFindsWhatTheCrewWantsToBePaid(t *testing.T) {
	t.Parallel()
	for text, want := range map[string]int64{
		"廚房排水管爛掉，追加 6000 元，可以做嗎？": 6000,
		"兩工，一工3500":      7000,
		"每坪2800，地坪要重整":   0,
		"管線要重拉，要加錢":      0,
		"這段另外算":          0,
		"多三個插座，工錢要補貼一點錢": 0,
	} {
		if got, ok := ExtraPayAskIn(text); !ok || got.Total != want {
			t.Errorf("ExtraPayAskIn(%q) = %+v, %t, want %d", text, got, ok, want)
		}
	}
	for _, text := range []string{"浴室牆角漏水", "櫃子 3500 mm 放不下", "插座位置跟圖不同", "水管往左移 10 公分可以嗎"} {
		if got, ok := ExtraPayAskIn(text); ok {
			t.Errorf("ExtraPayAskIn(%q) = %+v, want no ask", text, got)
		}
	}
}

func TestTheAmountTheCrewFilledInWinsOverTheirWords(t *testing.T) {
	t.Parallel()
	for _, text := range []string{"排水管爛掉", "排水管爛掉，追加 6000 元", "兩工，一工3500"} {
		ask, asks := ExtraPayAskOf(text, 3000)
		cost, named := ExtraCostOf(text, 3000)
		if !asks || ask.Total != 3000 || !named || cost != (SpokenCost{Amount: 3000, Unit: "式", QuantityMilli: 1000}) {
			t.Errorf("%q with 3,000 filled in: ask %+v %t, cost %+v %t", text, ask, asks, cost, named)
		}
	}
	if ask, asks := ExtraPayAskOf("加 3000", 0); !asks || ask.Total != 3000 {
		t.Errorf("words alone: %+v %t", ask, asks)
	}
	if ask, asks := ExtraPayAskOf("浴室牆角漏水", 0); asks {
		t.Errorf("no ask expected: %+v", ask)
	}
}
