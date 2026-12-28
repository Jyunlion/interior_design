package main

import (
	"net/http"
	"slices"
	"strings"
	"testing"
)

func pageAnswer(status int, contentType, body string) answers {
	return answers{"/api/x": {page: page{route: "/api/x", path: "/api/x"}, status: status, contentType: contentType, body: []byte(body)}}
}

func jsonDifferences(before, after string) []string {
	return described(differences(pageAnswer(http.StatusOK, "application/json", before), pageAnswer(http.StatusOK, "application/json", after)))
}

func described(findings []finding) []string {
	texts := []string{}
	for _, finding := range findings {
		texts = append(texts, strings.TrimSpace(finding.field+" "+finding.kind))
	}
	return texts
}

func TestDifferencesInJSONAnswers(t *testing.T) {
	cases := map[string]struct {
		before, after string
		want          []string
	}{
		"same":                    {`{"a":1}`, `{"a":1}`, []string{}},
		"new field":               {`{"a":1}`, `{"a":1,"b":2}`, []string{}},
		"new field in a list":     {`[{"id":1}]`, `[{"id":1,"b":2}]`, []string{}},
		"opened again":            {`{"openCount":1,"lastOpenedAt":"x"}`, `{"openCount":3,"lastOpenedAt":"y"}`, []string{}},
		"history opened again":    {`{"events":[{"kind":"opened","times":1,"lastAt":"x"}]}`, `{"events":[{"kind":"opened","times":2,"lastAt":"y"}]}`, []string{}},
		"history sent again":      {`{"events":[{"kind":"sent","lastAt":"x"}]}`, `{"events":[{"kind":"sent","lastAt":"y"}]}`, []string{"events[].lastAt 值變了"}},
		"field gone":              {`{"a":{"b":false}}`, `{"a":{}}`, []string{"a.b 欄位不見了"}},
		"value changed":           {`{"a":[{"id":7,"total":1000}]}`, `{"a":[{"id":7,"total":1001}]}`, []string{"a[].total 值變了"}},
		"null became a list":      {`{"a":null}`, `{"a":[]}`, []string{"a 值變了"}},
		"number became text":      {`{"a":1}`, `{"a":"1"}`, []string{"a 值變了"}},
		"large numbers stay":      {`{"a":9007199254740993}`, `{"a":9007199254740992}`, []string{"a 值變了"}},
		"row gone":                {`[{"id":1},{"id":2},{"id":3}]`, `[{"id":1},{"id":3}]`, []string{"[] 少了一筆"}},
		"row added":               {`[{"id":1}]`, `[{"id":2},{"id":1}]`, []string{"[] 多了一筆"}},
		"order changed":           {`[{"id":1},{"id":2}]`, `[{"id":2},{"id":1}]`, []string{"[] 順序變了"}},
		"rows without an id":      {`[{"a":1},{"a":2}]`, `[{"a":1}]`, []string{"[] 筆數不同"}},
		"rows sharing an id":      {`[{"id":1,"a":1},{"id":1,"a":2}]`, `[{"id":1,"a":1},{"id":1,"a":3}]`, []string{"[].a 值變了"}},
		"text gone from a list":   {`["a","b"]`, `["b"]`, []string{"[] 少了一筆"}},
		"text added to a list":    {`["a","b"]`, `["a","c","b"]`, []string{"[] 多了一筆"}},
		"text list reordered":     {`["a","b"]`, `["b","a"]`, []string{"[] 順序變了"}},
		"text repeated in a list": {`["a","a"]`, `["a"]`, []string{"[] 順序變了"}},
	}
	for name, test := range cases {
		t.Run(name, func(t *testing.T) {
			if got := jsonDifferences(test.before, test.after); !slices.Equal(got, test.want) {
				t.Fatalf("got %q, want %q", got, test.want)
			}
		})
	}
}

func TestDifferencesInStatusAndFiles(t *testing.T) {
	cases := map[string]struct {
		before, after answers
		want          []string
	}{
		"status":            {pageAnswer(200, "application/json", `{}`), pageAnswer(500, "application/json", `{}`), []string{"狀態碼不同"}},
		"calendar stamp":    {pageAnswer(200, "text/calendar", "A\r\nDTSTAMP:1\r\nB"), pageAnswer(200, "text/calendar", "A\r\nDTSTAMP:2\r\nB"), []string{}},
		"calendar text":     {pageAnswer(200, "text/calendar", "A\r\nB"), pageAnswer(200, "text/calendar", "A\r\nC"), []string{"內容不同"}},
		"CSV column added":  {pageAnswer(200, "text/csv", "月份,收款\r\n1,2\r\n"), pageAnswer(200, "text/csv", "月份,收款,開銷\r\n1,2,3\r\n"), []string{}},
		"CSV value changed": {pageAnswer(200, "text/csv", "月份,收款\r\n1,2\r\n"), pageAnswer(200, "text/csv", "月份,收款\r\n1,20\r\n"), []string{"內容不同"}},
		"photo bytes":       {pageAnswer(200, "image/jpeg", "abc"), pageAnswer(200, "image/jpeg", "abd"), []string{"檔案內容不同"}},
	}
	for name, test := range cases {
		t.Run(name, func(t *testing.T) {
			if got := described(differences(test.before, test.after)); !slices.Equal(got, test.want) {
				t.Fatalf("got %q, want %q", got, test.want)
			}
		})
	}
}

func TestSameDifferenceOnManyPagesIsReportedOnce(t *testing.T) {
	before, after := answers{}, answers{}
	for _, path := range []string{"/api/cases/1", "/api/cases/2"} {
		before[path] = answer{page: page{route: "/api/cases/{id}", path: path}, status: 200, body: []byte(`{"name":"舊"}`)}
		after[path] = answer{page: page{route: "/api/cases/{id}", path: path}, status: 200, body: []byte(`{"name":"新"}`)}
	}
	found := differences(before, after)
	if len(found) != 1 || found[0].count != 2 {
		t.Fatalf("got %+v", found)
	}
	if got, want := found[0].String(), `/api/cases/{id} name 值變了："舊" → "新"（2 處，例如 /api/cases/1）`; got != want {
		t.Fatalf("got %s, want %s", got, want)
	}
}

func TestAPageMissingFromTheNewAnswersIsReported(t *testing.T) {
	if got := described(differences(pageAnswer(200, "", `{}`), answers{})); !slices.Equal(got, []string{"狀態碼不同"}) {
		t.Fatalf("got %q", got)
	}
}

func TestOnlyExpectedChangesOfThisProductionVersionAreAllowed(t *testing.T) {
	found := []finding{
		{route: "/api/cash-flow", field: "weeks[].items[].on", kind: valueChanged},
		{route: "/api/cash-flow", field: "total", kind: valueChanged},
		{route: "/api/cases", field: "weeks[].items[].on", kind: valueChanged},
		{route: "/api/cash-flow", field: "weeks[].items[].on", kind: fieldGone},
	}
	allowed := []allowedChange{{route: "/api/cash-flow", field: "weeks[].*", kind: valueChanged, reason: "改用排程日期"}}
	unexpected, expected := split(found, allowed)
	if !slices.Equal(unexpected, found[1:]) || len(expected) != 1 || expected["改用排程日期"] != 1 {
		t.Fatalf("unexpected %+v, expected %+v", unexpected, expected)
	}
	if len(allowedFor("0000000000")) != 0 {
		t.Fatal("expected changes of an earlier production version must not apply to a later one")
	}
}

func TestExpectedChangesNameTheirVersionAndReason(t *testing.T) {
	for _, change := range expectedChanges {
		if len(change.production) < 8 || change.route == "" || change.field == "" || change.reason == "" {
			t.Errorf("incomplete expected change %+v", change)
		}
	}
}

func TestLinksTheOldVersionNeverHadAreSetAside(t *testing.T) {
	got := answers{
		"1": {page: page{route: "/api/share/{lights}"}, status: 500},
		"2": {page: page{route: "/api/share/{quote}"}, status: 500},
		"3": {page: page{route: "/api/cases"}, status: 200},
	}
	known, added := withoutLinksNewTo([]string{"quote"}, got)
	if len(known) != 2 || !slices.Equal(added, []string{"lights"}) {
		t.Errorf("known %v, added %v", known, added)
	}
	if found := serverErrors(known); len(found) != 1 || found[0].route != "/api/share/{quote}" {
		t.Errorf("found %+v", found)
	}
}
