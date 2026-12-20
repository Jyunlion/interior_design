package domain

import (
	"encoding/json"
	"os"
	"testing"
)

type todoDueOffsetCases struct {
	Valid []struct {
		Offset TodoDueOffset `json:"offset"`
		Want   bool          `json:"want"`
	} `json:"valid"`
	DueOn []struct {
		Offset   TodoDueOffset `json:"offset"`
		StartOn  string        `json:"startOn"`
		FinishOn string        `json:"finishOn"`
		Want     string        `json:"want"`
	} `json:"dueOn"`
}

func loadTodoDueOffsetCases(t *testing.T) todoDueOffsetCases {
	t.Helper()
	raw, err := os.ReadFile("../../../frontend/src/lib/todoDueOffset.cases.json")
	if err != nil {
		t.Fatalf("read shared todo due offset cases: %v", err)
	}
	var cases todoDueOffsetCases
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatalf("decode shared todo due offset cases: %v", err)
	}
	if len(cases.Valid) == 0 || len(cases.DueOn) == 0 {
		t.Fatal("shared todo due offset cases are empty")
	}
	return cases
}

func TestTodoDueOffsetValid(t *testing.T) {
	t.Parallel()
	for _, c := range loadTodoDueOffsetCases(t).Valid {
		if got := c.Offset.Valid(); got != c.Want {
			t.Errorf("%+v.Valid() = %v, want %v", c.Offset, got, c.Want)
		}
	}
}

func TestTodoDueOffsetDueOn(t *testing.T) {
	t.Parallel()
	for _, c := range loadTodoDueOffsetCases(t).DueOn {
		if got := c.Offset.DueOn(c.StartOn, c.FinishOn); got != c.Want {
			t.Errorf("%+v.DueOn(%q, %q) = %q, want %q", c.Offset, c.StartOn, c.FinishOn, got, c.Want)
		}
	}
}
