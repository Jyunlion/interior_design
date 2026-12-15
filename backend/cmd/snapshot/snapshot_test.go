package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestNormalizeDropsVolatileKeysAtAnyDepth(t *testing.T) {
	n := newNormalizer(defaultVolatileKeys, "")
	body := `{"exportedAt":"2026-12-15T01:02:03Z","cases":[{"id":1,"lastOpenedAt":"x","total":1200,"links":{"first_opened_at":"y","openCount":2}}],"tables":{"backup_log":[{"id":1}],"cases":[]}}`
	got, err := n.normalizeResponse(200, "application/json; charset=utf-8", []byte(body))
	if err != nil {
		t.Fatal(err)
	}
	text := string(got)
	for _, gone := range []string{"exportedAt", "lastOpenedAt", "first_opened_at", "backup_log"} {
		if strings.Contains(text, gone) {
			t.Errorf("%s should be removed:\n%s", gone, text)
		}
	}
	for _, kept := range []string{`"status": 200`, `"openCount": 2`, `"total": 1200`, `"cases": []`} {
		if !strings.Contains(text, kept) {
			t.Errorf("missing %s:\n%s", kept, text)
		}
	}
}

func TestNormalizeIsIndependentOfKeyOrderAndKeepsBigNumbers(t *testing.T) {
	n := newNormalizer(nil, "")
	first, err := n.normalizeResponse(200, "application/json", []byte(`{"b":9007199254740993,"a":"台北"}`))
	if err != nil {
		t.Fatal(err)
	}
	second, err := n.normalizeResponse(200, "application/json", []byte(`{"a":"台北","b":9007199254740993}`))
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(first, second) {
		t.Fatalf("key order changed output:\n%s\n%s", first, second)
	}
	if !strings.Contains(string(first), "9007199254740993") {
		t.Fatalf("number lost precision: %s", first)
	}
}

func TestNormalizeTextDropsCalendarStamps(t *testing.T) {
	n := newNormalizer(nil, "")
	got, err := n.normalizeResponse(200, "text/calendar", []byte("BEGIN:VEVENT\r\nDTSTAMP:20261215T010203Z\r\nSUMMARY:水電\r\nEND:VEVENT\r\n"))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(got), "DTSTAMP") || !strings.Contains(string(got), "SUMMARY:水電") {
		t.Fatalf("unexpected text normalization: %s", got)
	}
}

func TestNormalizeReplacesServerBaseURL(t *testing.T) {
	n := newNormalizer(nil, "http://localhost:18085")
	got, err := n.normalizeResponse(200, "application/json", []byte(`{"link":"http://localhost:18085/s/abc"}`))
	if err != nil {
		t.Fatal(err)
	}
	ics, err := n.normalizeResponse(200, "text/calendar", []byte("DESCRIPTION:回報：http://localhost:18085/s/x"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(got), `"{base-url}/s/abc"`) || !strings.Contains(string(ics), "{base-url}/s/x") {
		t.Fatalf("base url kept:\n%s\n%s", got, ics)
	}
}

func TestDiffValuesListsPathsOfChanges(t *testing.T) {
	before, _ := decodeJSON([]byte(`{"status":200,"body":{"items":[{"total":100},{"total":5}],"name":"a","gone":1}}`))
	after, _ := decodeJSON([]byte(`{"status":200,"body":{"items":[{"total":120}],"name":"a","added":true}}`))
	var lines []string
	for _, d := range diffValues(before, after, 0) {
		lines = append(lines, d.String())
	}
	want := []string{
		` $.body.added: (missing) -> true`,
		` $.body.gone: 1 -> (missing)`,
		` $.body.items.length: 2 -> 1`,
		` $.body.items[0].total: 100 -> 120`,
	}
	if strings.Join(lines, "\n") != strings.Join(want, "\n") {
		t.Fatalf("got\n%s\nwant\n%s", strings.Join(lines, "\n"), strings.Join(want, "\n"))
	}
}

func TestDiffValuesLimitsListedDifferences(t *testing.T) {
	before, _ := decodeJSON([]byte(`[1,2,3,4]`))
	after, _ := decodeJSON([]byte(`[5,6,7,8]`))
	found := diffValues(before, after, 2)
	if len(found) != 3 || !strings.Contains(found[2].before, "2 more differences") {
		t.Fatalf("unexpected limited diff: %v", found)
	}
}

func TestCompareDirsReportsChangedAndMissingFiles(t *testing.T) {
	before, after := t.TempDir(), t.TempDir()
	write := func(dir, name, content string) {
		path := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o750); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write(before, "cases.json", `{"status":200,"body":[]}`)
	write(after, "cases.json", `{"status":200,"body":[]}`)
	write(before, "cases/1/quotes.json", `{"status":200,"body":[{"total":1}]}`)
	write(after, "cases/1/quotes.json", `{"status":500,"body":[{"total":1}]}`)
	write(before, "share/abc.json", `{"status":200,"body":{}}`)
	write(after, "crews.json", `{"status":200,"body":[]}`)
	differences, err := compareDirs(before, after, 0)
	if err != nil {
		t.Fatal(err)
	}
	var lines []string
	for _, d := range differences {
		lines = append(lines, d.String())
	}
	want := []string{
		"cases/1/quotes.json $.status: 200 -> 500",
		"crews.json: only in " + after,
		"share/abc.json: only in " + before,
	}
	if strings.Join(lines, "\n") != strings.Join(want, "\n") {
		t.Fatalf("got\n%s\nwant\n%s", strings.Join(lines, "\n"), strings.Join(want, "\n"))
	}
	same, err := compareDirs(before, before, 0)
	if err != nil || len(same) != 0 {
		t.Fatalf("a snapshot should equal itself: %v %v", same, err)
	}
}

func TestSnapshotFileNameIsStableAndSafe(t *testing.T) {
	cases := map[string]string{
		"/api/cases":               "cases.json",
		"/api/cases?archived=true": "cases@archived=true.json",
		"/api/cases/12/line-days/2026-01-02/messages": filepath.Join("cases", "12", "line-days", "2026-01-02", "messages.json"),
		"/api/search?q=%E7%8E%8B12+%E6%B0%B4":         "search@q=王12_水.json",
		"/api/share/..":                               filepath.Join("share", "_.json"),
	}
	for path, want := range cases {
		if got := snapshotFileName(path); got != want {
			t.Errorf("snapshotFileName(%q) = %q, want %q", path, got, want)
		}
	}
}

func TestCollectTokensFindsTokenFieldsAnywhere(t *testing.T) {
	value, _ := decodeJSON([]byte(`[{"id":1,"progressToken":"p1","quotes":[{"shareToken":"q1"},{"shareToken":""}]},{"token":"t1","name":"x"}]`))
	tokens := map[string]bool{}
	collectTokens(value, tokens)
	if len(tokens) != 3 || !tokens["p1"] || !tokens["q1"] || !tokens["t1"] {
		t.Fatalf("unexpected tokens: %v", tokens)
	}
}

func TestSortedIDsMergesListsNumerically(t *testing.T) {
	first, _ := decodeJSON([]byte(`[{"id":10},{"id":2}]`))
	second, _ := decodeJSON([]byte(`[{"id":2},{"id":1}]`))
	if got := strings.Join(sortedIDs(first, second), ","); got != "1,2,10" {
		t.Fatalf("got %s", got)
	}
}
