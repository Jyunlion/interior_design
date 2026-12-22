package domain

import (
	"encoding/json"
	"os"
	"testing"
)

type tradeKeyCases struct {
	Keys      [][2]string `json:"keys"`
	Different [][2]string `json:"different"`
}

func loadTradeKeyCases(t *testing.T) tradeKeyCases {
	t.Helper()
	raw, err := os.ReadFile("../../../frontend/src/lib/tradeKey.cases.json")
	if err != nil {
		t.Fatalf("read shared trade key cases: %v", err)
	}
	var cases tradeKeyCases
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatalf("decode shared trade key cases: %v", err)
	}
	if len(cases.Keys) == 0 || len(cases.Different) == 0 {
		t.Fatal("shared trade key cases are empty")
	}
	return cases
}

func TestTradeKey(t *testing.T) {
	t.Parallel()
	for _, c := range loadTradeKeyCases(t).Keys {
		if got := TradeKey(c[0]); got != c[1] {
			t.Errorf("TradeKey(%q) = %q, want %q", c[0], got, c[1])
		}
	}
}

func TestSameTrade(t *testing.T) {
	t.Parallel()
	cases := loadTradeKeyCases(t)
	for _, c := range cases.Keys {
		if c[1] != "" && !SameTrade(c[0], c[1]) {
			t.Errorf("SameTrade(%q, %q) = false, want true", c[0], c[1])
		}
	}
	for _, c := range cases.Different {
		if SameTrade(c[0], c[1]) {
			t.Errorf("SameTrade(%q, %q) = true, want false", c[0], c[1])
		}
	}
}
