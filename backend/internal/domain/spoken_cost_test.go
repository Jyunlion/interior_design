package domain

import "testing"

func TestSpokenCostInReadsTheOneAmountTheCrewNamed(t *testing.T) {
	for text, want := range map[string]SpokenCost{
		"廚房排水管爛掉，追加 6000 元，可以做嗎？": {6000, "式", 1000},
		"牆內漏水要換管追加6,000元":         {6000, "式", 1000},
		"工錢大概要六千塊，好嗎":             {6000, "式", 1000},
		"插座多三個，加 2400":            {2400, "式", 1000},
		"換 3000K 的燈，加 6k":         {6000, "式", 1000},
		"換線 NT6k":                 {6000, "式", 1000},
		"NT$ 3,500":               {3500, "式", 1000},
		"總共 1.2 萬，水管全換":           {12000, "式", 1000},
		"補 5 千元":                  {5000, "式", 1000},
		"一共要兩萬三千五百元":              {23500, "式", 1000},
		"加三千五":                    {3500, "式", 1000},
		"加1萬5":                    {15000, "式", 1000},
		"加一萬零五百元":                 {10500, "式", 1000},
		"要加兩工，一工3500，共七千":         {7000, "式", 1000},
		"兩工，一工3500":               {3500, "工", 2000},
		"地坪不平要重整，每坪2800":          {2800, "坪", 0},
		"多做一天 3500/工，隔天收尾":        {3500, "工", 0},
	} {
		if got, ok := SpokenCostIn(text); !ok || got != want {
			t.Errorf("SpokenCostIn(%q) = %+v, %t, want %+v", text, got, ok, want)
		}
	}
}

func TestSpokenCostInDoesNotGuess(t *testing.T) {
	for _, text := range []string{"", "浴室牆內漏水要換管", "櫃體往左移 100 公分", "材料 2000 元，工錢 3000 元", "主臥改成 3000K 的燈", "加 9999999999 元"} {
		if got, ok := SpokenCostIn(text); ok {
			t.Errorf("SpokenCostIn(%q) guessed %+v", text, got)
		}
	}
}
