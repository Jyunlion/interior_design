package httpapi

import (
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestUntouchedBuiltInTemplatesAreMarkedAsExamples(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()

	for _, templates := range []struct{ path, listsField, linesField string }{
		{"/api/work-standards", "lists", "lines"},
		{"/api/photo-lists", "lists", "names"},
		{"/api/care-guides", "guides", "tips"},
	} {
		expect := func(step string, lists []map[string]any, own int) {
			t.Helper()
			if len(lists) < 2 {
				t.Fatalf("%s %s: %+v", templates.path, step, lists)
			}
			for i, list := range lists {
				if list["example"] != (i != own) {
					t.Fatalf("%s %s: list %d = %+v", templates.path, step, i, list)
				}
			}
		}
		var lists []map[string]any
		tc.do(http.MethodGet, templates.path, nil, http.StatusOK, &lists)
		expect("built in", lists, -1)

		inputs := []map[string]any{}
		for _, list := range lists {
			inputs = append(inputs, map[string]any{"trade": list["trade"], templates.linesField: list[templates.linesField]})
		}
		builtIn := inputs[1][templates.linesField]
		inputs[1][templates.linesField] = []string{"我自己的做法"}
		tc.do(http.MethodPut, templates.path, map[string]any{templates.listsField: inputs}, http.StatusOK, &lists)
		expect("one trade edited", lists, 1)
		tc.do(http.MethodGet, templates.path, nil, http.StatusOK, &lists)
		expect("one trade edited and reloaded", lists, 1)

		inputs[1][templates.linesField] = builtIn
		tc.do(http.MethodPut, templates.path, map[string]any{templates.listsField: inputs}, http.StatusOK, &lists)
		expect("changed back", lists, -1)
	}

	if (store.IsExampleCareGuide(store.CareGuide{Trade: "木作", Tips: store.DefaultCareGuides[1].Tips})) {
		t.Fatal("the lines of another trade are not the example of this one")
	}
}
