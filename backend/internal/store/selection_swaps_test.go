package store

import (
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

func TestTheAgreedLineOfASelectionIsFoundBySpaceOrByName(t *testing.T) {
	floor := Selection{Location: "客廳", Item: "地板", Trade: "木作"}
	for name, test := range map[string]struct {
		line domain.LineItem
		want bool
	}{
		"same space":          {domain.LineItem{Trade: "木作工程", Space: "客廳", Name: "超耐磨地板", Unit: "坪"}, true},
		"space in the name":   {domain.LineItem{Trade: "木作工程", Name: "客廳地板", Unit: "坪"}, true},
		"space left out":      {domain.LineItem{Trade: "木作工程", Name: "地板", Unit: "坪"}, false},
		"another space":       {domain.LineItem{Trade: "木作工程", Space: "主臥", Name: "地板", Unit: "坪"}, false},
		"another trade":       {domain.LineItem{Trade: "油漆工程", Space: "客廳", Name: "地板", Unit: "坪"}, false},
		"a lump sum quantity": {domain.LineItem{Trade: "木作工程", Space: "客廳", Name: "地板", Unit: "式"}, false},
	} {
		if got := floor.describes(test.line); got != test.want {
			t.Errorf("%s: describes = %v, want %v", name, got, test.want)
		}
	}
}
