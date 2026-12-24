package domain

import (
	"slices"
	"testing"
)

func TestSpaceKeyReadsTheSameRoomWrittenDifferently(t *testing.T) {
	same := [][]string{
		{"主臥", "主臥室", "主臥房", " 主 臥 ", "主卧室"},
		{"次臥1", "次臥室 1", "次臥一", "次臥１"},
		{"主臥浴室", "主浴", "主衛", "主臥衛浴", "主臥室浴室"},
		{"客浴室", "客浴", "客衛浴"},
		{"陽台", "陽臺"},
		{"2樓主臥", "2F 主臥室", "二樓主臥房"},
	}
	for _, names := range same {
		for _, name := range names[1:] {
			if SpaceKey(name) != SpaceKey(names[0]) {
				t.Errorf("%q reads as %q, %q as %q", names[0], SpaceKey(names[0]), name, SpaceKey(name))
			}
		}
	}
	different := []string{"主臥", "次臥", "次臥1", "次臥2", "主臥浴室", "客浴室", "浴室", "廁所", "小孩房", "兒童房", "客廳", "客餐廳", "餐廳", "陽台", "前陽台", "工作陽台", "更衣室", "主臥更衣室", "2樓主臥"}
	seen := map[string]string{}
	for _, name := range different {
		if other, taken := seen[SpaceKey(name)]; taken {
			t.Errorf("%q and %q are different rooms but read the same", name, other)
		}
		seen[SpaceKey(name)] = name
	}
}

func namesOf(book *SpaceBook) []string {
	names := []string{}
	for at := range book.Len() {
		names = append(names, book.Name(at))
	}
	return names
}

func TestSpaceBookKeepsOneSpaceAndEveryNameItGoesBy(t *testing.T) {
	book := NewSpaceBook([]string{"客廳", "主臥"})
	for _, name := range []string{"主臥室", "主臥", "書房", "主臥房", " ", "書房"} {
		book.Add(name)
	}
	if want := []string{"客廳", "主臥", "書房"}; !slices.Equal(namesOf(book), want) {
		t.Fatalf("spaces = %v, want %v", namesOf(book), want)
	}
	if want := []string{"主臥", "主臥室", "主臥房"}; !slices.Equal(book.Names(1), want) {
		t.Fatalf("names = %v, want %v", book.Names(1), want)
	}
}

func TestSpaceBookNeverMergesTwoMeasuredRooms(t *testing.T) {
	book := NewSpaceBook([]string{"主臥", "主臥室"})
	if book.Len() != 2 {
		t.Fatalf("spaces = %v", namesOf(book))
	}
	second, _ := book.Add("主臥室")
	if second != 1 {
		t.Errorf("主臥室 went to %q", book.Name(second))
	}
	third, _ := book.Add("主臥房")
	if third != 2 || book.Name(third) != "主臥房" {
		t.Errorf("an unclear spelling joined %q", book.Name(third))
	}
	if at, found := book.Place("主臥床頭"); found {
		t.Errorf("an unclear place joined %q", book.Name(at))
	}
}

func TestSpaceBookPlacesFreeText(t *testing.T) {
	cases := map[string]string{
		"主臥室":     "主臥",
		"主臥衣櫃旁":   "主臥",
		"主臥浴室門口":  "主臥浴室",
		"主浴":      "主臥浴室",
		"次臥 2 窗邊": "",
		"客廳看玄關":   "客廳",
		"客廳電視牆":   "客廳",
		"餐廳中島":    "餐廳",
		"廚房":      "廚房",
		"琴房":      "琴房",
		"大門":      "",
		"整體風格":    "",
		"客廳、餐廳":   "",
		"":        "",
	}
	for text, want := range cases {
		book := NewSpaceBook([]string{"客廳", "主臥", "主臥浴室", "次臥"})
		got := ""
		if at, found := book.Place(text); found {
			got = book.Name(at)
		}
		if got != want {
			t.Errorf("Place(%q) = %q, want %q", text, got, want)
		}
	}
	book := NewSpaceBook([]string{"主臥"})
	if at, found := book.Find("主臥浴室"); found {
		t.Errorf("a bathroom nobody listed joined %q", book.Name(at))
	}
}

func TestSpaceBookReadsSecondAnglesOfTheSameRoom(t *testing.T) {
	book := NewSpaceBook([]string{"客廳", "次臥", "次臥 2"})
	for name, want := range map[string]string{"客廳 2": "客廳", "次臥 2": "次臥 2", "次臥": "次臥", "大門 2": ""} {
		got := ""
		if at, found := book.FindShot(name); found {
			got = book.Name(at)
		}
		if got != want {
			t.Errorf("FindShot(%q) = %q, want %q", name, got, want)
		}
	}
}

func TestSpaceBookFindsTheOnlyRoomASentenceNames(t *testing.T) {
	book := NewSpaceBook([]string{"客廳", "主臥", "廚房"})
	for text, want := range map[string]string{
		"主臥室木作封板完成": "主臥", "客廳、主臥配線": "", "主臥浴室防水": "", "電視（客廳）": "客廳", "次臥2 冷氣": "", "清運": "", "主臥封板，次臥批土": "", "廚房廚具進場": "廚房",
	} {
		got := ""
		if at, found := book.Mentioned(text); found {
			got = book.Name(at)
		}
		if got != want {
			t.Errorf("Mentioned(%q) = %q, want %q", text, got, want)
		}
	}
}
