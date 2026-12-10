package linechat

import (
	"errors"
	"reflect"
	"testing"
)

func TestParseIOSExport(t *testing.T) {
	text := "\uFEFF[LINE] 與王師傅（水電）的聊天\n儲存日期：2026/12/10 15:03\n\n" +
		"2026/12/09（二）\n" +
		"09:15\t王師傅（水電）\t今天開始廚房配管\n" +
		"09:20\t林設計\t好，記得拍照\n" +
		"18:02\t王師傅（水電）\t\"配管完成\n明天試水壓\"\n" +
		"18:05\t林設計\t[照片]\n" +
		"\n2026/12/10（三）\n" +
		"08:00\t王師傅（水電）\t試壓 OK\n"
	chat, err := Parse(text)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if chat.Name != "王師傅（水電）" {
		t.Errorf("name = %q", chat.Name)
	}
	want := []Message{
		{Date: "2026-12-09", Time: "09:15", Sender: "王師傅（水電）", Body: "今天開始廚房配管"},
		{Date: "2026-12-09", Time: "09:20", Sender: "林設計", Body: "好，記得拍照"},
		{Date: "2026-12-09", Time: "18:02", Sender: "王師傅（水電）", Body: "配管完成\n明天試水壓"},
		{Date: "2026-12-09", Time: "18:05", Sender: "林設計", Body: "[照片]"},
		{Date: "2026-12-10", Time: "08:00", Sender: "王師傅（水電）", Body: "試壓 OK"},
	}
	if !reflect.DeepEqual(chat.Messages, want) {
		t.Errorf("messages =\n%#v\nwant\n%#v", chat.Messages, want)
	}
}

func TestParseAndroidTwelveHourClock(t *testing.T) {
	text := "[LINE] 陳小姐的聊天記錄\r\n儲存日期： 2026/12/10 15:03\r\n\r\n" +
		"2026/12/09(週二)\r\n" +
		"上午12:05\t陳小姐\t還沒睡\r\n" +
		"上午09:30\t陳小姐\t\"客廳想加一盞嵌燈\r\n\r\n預算多少？\"\r\n" +
		"下午12:10\t設計師\t我估一下\r\n" +
		"下午03:45\t設計師\t約 3,500 元\r\n" +
		"下午03:46\t陳小姐已收回訊息\r\n"
	chat, err := Parse(text)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if chat.Name != "陳小姐" {
		t.Errorf("name = %q", chat.Name)
	}
	times := []string{}
	for _, message := range chat.Messages {
		times = append(times, message.Time)
	}
	if want := []string{"00:05", "09:30", "12:10", "15:45"}; !reflect.DeepEqual(times, want) {
		t.Errorf("times = %v, want %v", times, want)
	}
	if body := chat.Messages[1].Body; body != "客廳想加一盞嵌燈\n\n預算多少？" {
		t.Errorf("multi-line body = %q", body)
	}
}

func TestParseEnglishExport(t *testing.T) {
	text := "[LINE] Chat history with Mr. Lee\nSaved on: 12/10/2026, 15:03\n\nTue, 12/09/2026\n9:05 AM\tMr. Lee\tTiles arrived\n1:30 PM\tDesigner\tGreat\n"
	chat, err := Parse(text)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if chat.Name != "Mr. Lee" || len(chat.Messages) != 2 {
		t.Fatalf("chat = %#v", chat)
	}
	if got := chat.Messages[1]; got.Date != "2026-12-09" || got.Time != "13:30" {
		t.Errorf("second message = %#v", got)
	}
}

func TestParseRejectsTextWithoutMessages(t *testing.T) {
	for _, text := range []string{"", "hello there", "09:15\t王師傅\t沒有日期"} {
		if _, err := Parse(text); !errors.Is(err, ErrNoMessages) {
			t.Errorf("Parse(%q) error = %v, want ErrNoMessages", text, err)
		}
	}
}

func TestPlainSummarizerGroupsByChat(t *testing.T) {
	digest, err := PlainSummarizer{}.Summarize(t.Context(), DayRequest{Messages: []DayMessage{
		{ChatName: "王師傅", Time: "09:00", Sender: "王師傅", Body: "開工\n拆除"},
		{ChatName: "陳小姐", Time: "10:00", Sender: "陳小姐", Body: "加嵌燈"},
	}})
	if err != nil {
		t.Fatalf("summarize: %v", err)
	}
	want := "【王師傅】\n09:00 王師傅：開工 拆除\n\n【陳小姐】\n10:00 陳小姐：加嵌燈"
	if digest.LogText != want {
		t.Errorf("log text = %q, want %q", digest.LogText, want)
	}
	if digest.Progress == nil || digest.ChangeCandidates == nil {
		t.Error("lists must be empty, not nil, so the JSON has arrays")
	}
}
