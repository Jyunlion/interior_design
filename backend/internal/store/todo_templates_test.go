package store

import "testing"

func TestDefaultTodoTemplatesAreValid(t *testing.T) {
	normalized, err := normalizeTodoTemplates(DefaultTodoTemplates)
	if err != nil {
		t.Fatal(err)
	}
	if len(normalized) != len(DefaultTodoTemplates) {
		t.Fatalf("normalized %d templates", len(normalized))
	}
}
