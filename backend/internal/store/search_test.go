package store_test

import (
	"errors"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestSearchTermsSplitsDedupesAndCaps(t *testing.T) {
	terms, err := store.SearchTerms("  浴室  漏水 浴室 ABC abc d e f g ")
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(terms, "|"); got != "浴室|漏水|ABC|d|e" {
		t.Fatalf("terms = %s", got)
	}
	if _, err := store.SearchTerms(strings.Repeat("長", 101)); !errors.Is(err, store.ErrInvalid) {
		t.Fatalf("long query err = %v", err)
	}
}

func TestSnippetShowsContextAroundFirstMatch(t *testing.T) {
	body := "業主說明\n" + strings.Repeat("前", 30) + "主臥浴室天花板漏水，已請水電來看" + strings.Repeat("後", 40)
	snippet := store.Snippet(body, []string{"漏水", "主臥"})
	if !strings.HasPrefix(snippet, "…"+strings.Repeat("前", 12)+"主臥浴室") || !strings.HasSuffix(snippet, "…") {
		t.Fatalf("snippet = %s", snippet)
	}
	if got := []rune(strings.Trim(snippet, "…")); len(got) != 60 {
		t.Fatalf("snippet length = %d", len(got))
	}
	if got := store.Snippet("林師傅\n0912-345-678", []string{"0912"}); got != "0912-345-678" {
		t.Fatalf("matched line = %s", got)
	}
	if got := store.Snippet("\n客戶王先生\n", []string{"不存在"}); got != "客戶王先生" {
		t.Fatalf("fallback = %s", got)
	}
	if got := store.Snippet("Bathroom LEAK", []string{"leak"}); got != "Bathroom LEAK" {
		t.Fatalf("case-insensitive = %s", got)
	}
}

func TestExpandSearchTermAddsSynonymsOfWholeTerm(t *testing.T) {
	cases := map[string]string{
		"漏水":       "漏水|滲水|漏雨",
		"滲水":       "滲水|漏水|漏雨",
		"系統家具":     "系統家具|系統櫃|系統傢俱",
		"SILICONE": "SILICONE|矽利康|矽力康",
		"浴室漏水":     "浴室漏水",
		"王公館":      "王公館",
	}
	for term, want := range cases {
		if got := strings.Join(store.ExpandSearchTerm(term), "|"); got != want {
			t.Errorf("ExpandSearchTerm(%s) = %s, want %s", term, got, want)
		}
	}
}
