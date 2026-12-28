package domain

import "testing"

func TestWallLinesKeepBackWhatStrangersMustNotRead(t *testing.T) {
	client := WallClientInfo{Name: "陳美玲", Phone: "0912-345-678"}
	for text, want := range map[string]WallPrivacy{
		"平日 9:00–17:00 可施工，假日禁止敲打":     WallPublic,
		"電梯要先跟管理室登記、鋪保護板":              WallPublic,
		"管理室 02-2700-1234，停車請停 B2 訪客位": WallPublic,
		"板材長度超過 240 公分走貨梯":             WallPublic,
		"12/25 停電，不要進場":                WallPublic,
		"大門密碼 1234#":                   WallCode,
		"大門 1 2 3 4":                   WallCode,
		"大門１２３４":                       WallCode,
		"後門按 58#":                      WallCode,
		"*7788 開門":                     WallCode,
		"後門 0852":                      WallCode,
		"大門一二三四":                       WallCode,
		"鐵門 a12b9":                     WallCode,
		"鑰匙放在電表箱":                      WallCode,
		"跟警衛拿磁扣":                       WallCode,
		"WIFI: home":                   WallCode,
		"陳美玲會在家":                       WallClient,
		"陳小姐早上不方便":                     WallClient,
		"找屋主 0912345678":               WallClient,
		"有事打 0933-222-111":             WallPhone,
		"保證金 2 萬":                      WallMoney,
	} {
		lines := WallLines(text, client)
		if len(lines) != 1 || lines[0].Text != text || lines[0].Private != want {
			t.Errorf("WallLines(%q) = %+v, want %q", text, lines, want)
		}
	}
}

func TestWallLinesSplitRulesAndFollowACodeToTheNextLine(t *testing.T) {
	got := WallLines("1. 鋪保護板。禁止抽菸；垃圾當天帶走\n大門密碼：\n8 8\n\n- 收工關水關電\n9.5 噸車停後門", WallClientInfo{})
	want := []WallLine{{Text: "鋪保護板"}, {Text: "禁止抽菸"}, {Text: "垃圾當天帶走"}, {Text: "大門密碼：", Private: WallCode}, {Text: "8 8", Private: WallCode}, {Text: "收工關水關電"}, {Text: "9.5 噸車停後門"}}
	if len(got) != len(want) {
		t.Fatalf("lines = %+v", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("line %d = %+v, want %+v", i, got[i], want[i])
		}
	}
}

func TestForTheWallTakesOutTheClientAndCodesButKeepsTheWork(t *testing.T) {
	client := WallClientInfo{Name: "陳美玲", Phone: "0912345678"}
	for text, want := range map[string]string{
		"陳小姐梳妝台旁":              "業主梳妝台旁",
		"陳美玲的衣櫃":               "業主的衣櫃",
		"現場先打 0912-345-678 確認": "現場先打  確認",
		"密碼 1234":              "",
		"按 1234# 進門":           "",
		"電子鎖電源 110V":           "電子鎖電源 110V",
		"WiFi 分享器":             "WiFi 分享器",
		"60*60 磁磚，色號 RAL 7016": "60*60 磁磚，色號 RAL 7016",
	} {
		if got := client.ForTheWall(text); got != want {
			t.Errorf("ForTheWall(%q) = %q, want %q", text, got, want)
		}
	}
	if got := (WallClientInfo{}).ForTheWall("李先生"); got != "李先生" {
		t.Errorf("without a client name the text changed to %q", got)
	}
}
