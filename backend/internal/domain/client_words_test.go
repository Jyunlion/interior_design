package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestWithoutAmountsMatchesTheFrontendTable(t *testing.T) {
	raw, err := os.ReadFile("../../../frontend/src/lib/clientWords.cases.json")
	if err != nil {
		t.Skip("frontend sources are not checked out")
	}
	var table struct {
		Cases []struct{ Text, Told string } `json:"cases"`
	}
	if err := json.Unmarshal(raw, &table); err != nil {
		t.Fatal(err)
	}
	for _, tt := range table.Cases {
		if told := WithoutAmounts(tt.Text); told != tt.Told {
			t.Errorf("WithoutAmounts(%q) = %q, want %q", tt.Text, told, tt.Told)
		}
	}
}
