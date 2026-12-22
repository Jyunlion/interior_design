package store

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

func TestDefaultTodoTemplatesAreValid(t *testing.T) {
	normalized, err := normalizeTodoTemplates(DefaultTodoTemplates)
	if err != nil {
		t.Fatal(err)
	}
	if len(normalized) != len(DefaultTodoTemplates) {
		t.Fatalf("normalized %d templates", len(normalized))
	}
	first := normalized[0].Items[0]
	if first.Title != "向管委會申請裝修並繳保證金" || first.Anchor != domain.TodoAnchorStart || first.DaysBefore != 7 {
		t.Fatalf("permit item: %+v", first)
	}
	moving := normalized[1].Items[0]
	if moving.Title != "安排搬家日期" || moving.Anchor != domain.TodoAnchorFinish || moving.DaysBefore != 14 {
		t.Fatalf("moving item: %+v", moving)
	}
}

func TestTodoTemplateItemsDecodeLegacyStringsAndRejectUnknownFields(t *testing.T) {
	var templates []TodoTemplate
	raw := `[{"name":"交屋前","forClient":true,"items":["安排搬家日期",{"title":"準備窗簾量尺","anchor":"finish","daysBefore":14}]}]`
	if err := json.Unmarshal([]byte(raw), &templates); err != nil {
		t.Fatal(err)
	}
	items := templates[0].Items
	if len(items) != 2 || items[0] != (TodoTemplateItem{Title: "安排搬家日期"}) || items[1].Anchor != domain.TodoAnchorFinish || items[1].DaysBefore != 14 {
		t.Fatalf("items: %+v", items)
	}
	if err := json.Unmarshal([]byte(`[{"title":"x","extra":1}]`), &items); err == nil {
		t.Fatal("unknown item field accepted")
	}
}

func TestTodoTemplateRejectsInvalidDueOffset(t *testing.T) {
	for _, offset := range []domain.TodoDueOffset{{Anchor: "start", DaysBefore: 61}, {Anchor: "move", DaysBefore: 1}, {DaysBefore: 2}} {
		_, err := normalizeTodoTemplates([]TodoTemplateInput{{Name: "a", Items: []TodoTemplateItem{{Title: "x", TodoDueOffset: offset}}}})
		if !errors.Is(err, ErrInvalid) {
			t.Fatalf("%+v: %v", offset, err)
		}
	}
}

func TestTodoBulkInputPicksSharedOrPerItemDueDates(t *testing.T) {
	perItem, err := TodoBulkInput{Titles: []string{" a ", "b"}, DueDates: []string{"2027-01-01", ""}}.normalized()
	if err != nil {
		t.Fatal(err)
	}
	if perItem.DueDates[0] != "2027-01-01" || perItem.DueDates[1] != "" || perItem.Titles[0] != "a" {
		t.Fatalf("per item: %+v", perItem)
	}
	shared, err := TodoBulkInput{Titles: []string{"a", "b"}, DueOn: "2027-02-01", DueDates: []string{"2027-01-01", ""}}.normalized()
	if err != nil {
		t.Fatal(err)
	}
	if shared.DueDates[0] != "2027-02-01" || shared.DueDates[1] != "2027-02-01" {
		t.Fatalf("shared wins: %+v", shared)
	}
	legacy, err := TodoBulkInput{Titles: []string{"a"}}.normalized()
	if err != nil || legacy.DueDates[0] != "" {
		t.Fatalf("legacy: %+v %v", legacy, err)
	}
	for _, input := range []TodoBulkInput{
		{Titles: []string{"a", "b"}, DueDates: []string{"2027-01-01"}},
		{Titles: []string{"a"}, DueDates: []string{"1/1"}},
	} {
		if _, err := input.normalized(); !errors.Is(err, ErrInvalid) {
			t.Fatalf("%+v: %v", input, err)
		}
	}
}
