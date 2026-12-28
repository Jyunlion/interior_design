package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"strings"
)

const (
	fieldGone    = "欄位不見了"
	valueChanged = "值變了"
	rowGone      = "少了一筆"
	rowAdded     = "多了一筆"
	orderChanged = "順序變了"
)

var volatileFields = map[string]bool{
	"exported_at":    true,
	"lastExportAt":   true,
	"exportedAt":     true,
	"lastOpenedAt":   true,
	"last_opened_at": true,
	"openCount":      true,
	"open_count":     true,
}

var volatileFieldsOfOpenedLink = map[string]bool{
	"lastAt": true,
	"times":  true,
}

type finding struct {
	route   string
	field   string
	kind    string
	example string
	path    string
	count   int
}

func (f finding) String() string {
	text := f.kind
	if f.route != "" {
		text = fmt.Sprintf("%s %s %s", f.route, f.field, f.kind)
	}
	if f.example != "" {
		text += "：" + f.example
	}
	if f.path != "" {
		text += fmt.Sprintf("（%d 處，例如 %s）", f.count, f.path)
	}
	return text
}

type comparison struct {
	page  page
	found map[string]*finding
}

func differences(before, after answers) []finding {
	found := map[string]*finding{}
	for _, key := range slices.Sorted(maps.Keys(before)) {
		comparison{page: before[key].page, found: found}.answers(before[key], after[key])
	}
	return ordered(found)
}

func serverErrors(got answers) []finding {
	found := map[string]*finding{}
	for _, key := range slices.Sorted(maps.Keys(got)) {
		if got[key].status >= http.StatusInternalServerError {
			comparison{page: got[key].page, found: found}.add("", "伺服器錯誤", shorten(string(got[key].body)))
		}
	}
	return ordered(found)
}

func withoutLinksNewTo(linkKinds []string, got answers) (known answers, added []string) {
	known = answers{}
	for key, answer := range got {
		kind, isLink := strings.CutPrefix(answer.page.route, "/api/share/{")
		kind = strings.TrimSuffix(kind, "}")
		if !isLink || strings.Contains(kind, "/") || slices.Contains(linkKinds, kind) {
			known[key] = answer
		} else if !slices.Contains(added, kind) {
			added = append(added, kind)
		}
	}
	slices.Sort(added)
	return known, added
}

func ordered(found map[string]*finding) []finding {
	list := make([]finding, 0, len(found))
	for _, key := range slices.Sorted(maps.Keys(found)) {
		list = append(list, *found[key])
	}
	return list
}

func (c comparison) add(field, kind, example string) {
	key := c.page.route + " " + field + " " + kind
	if existing := c.found[key]; existing != nil {
		existing.count++
		return
	}
	c.found[key] = &finding{route: c.page.route, field: field, kind: kind, example: example, path: c.page.path, count: 1}
}

func (c comparison) answers(before, after answer) {
	if before.status != after.status {
		c.add("", "狀態碼不同", fmt.Sprintf("%d → %d %s", before.status, after.status, shorten(string(after.body))))
		return
	}
	oldValue, oldIsJSON := decode(before.body)
	newValue, newIsJSON := decode(after.body)
	switch {
	case oldIsJSON && newIsJSON:
		c.values("", oldValue, newValue)
	case before.contentType != after.contentType:
		c.add("", "檔案類型不同", before.contentType+" → "+after.contentType)
	case strings.HasPrefix(before.contentType, "text/"):
		c.lines(string(before.body), string(after.body), strings.HasPrefix(before.contentType, "text/csv"))
	case holdsBuildTime(before.contentType):
	case !bytes.Equal(before.body, after.body):
		c.add("", "檔案內容不同", fmt.Sprintf("%d → %d bytes", len(before.body), len(after.body)))
	}
}

func holdsBuildTime(contentType string) bool {
	return contentType == "application/zip" || strings.Contains(contentType, "spreadsheetml")
}

func decode(body []byte) (any, bool) {
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.UseNumber()
	var value any
	err := decoder.Decode(&value)
	return value, err == nil
}

func (c comparison) lines(before, after string, columnsMayFollow bool) {
	oldLines, newLines := stableLines(before), stableLines(after)
	for i, line := range oldLines {
		if i >= len(newLines) {
			c.add("", "內容變短", shorten(line))
			return
		}
		if line != newLines[i] && (!columnsMayFollow || !strings.HasPrefix(newLines[i], line+",")) {
			c.add("", "內容不同", shorten(line)+" → "+shorten(newLines[i]))
			return
		}
	}
	if len(newLines) > len(oldLines) {
		c.add("", "內容變長", shorten(newLines[len(oldLines)]))
	}
}

func stableLines(text string) []string {
	return slices.DeleteFunc(strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n"), func(line string) bool { return strings.HasPrefix(line, "DTSTAMP:") })
}

func (c comparison) values(field string, before, after any) {
	switch old := before.(type) {
	case map[string]any:
		if current, ok := after.(map[string]any); ok {
			c.objects(field, old, current)
			return
		}
	case []any:
		if current, ok := after.([]any); ok {
			c.lists(field, old, current)
			return
		}
	default:
		if before == after {
			return
		}
	}
	c.add(field, valueChanged, show(before)+" → "+show(after))
}

func (c comparison) objects(field string, before, after map[string]any) {
	for _, name := range slices.Sorted(maps.Keys(before)) {
		if volatileFields[name] || (before["kind"] == "opened" && volatileFieldsOfOpenedLink[name]) {
			continue
		}
		inner := strings.TrimPrefix(field+"."+name, ".")
		value, ok := after[name]
		if !ok {
			c.add(inner, fieldGone, "原本是 "+show(before[name]))
			continue
		}
		c.values(inner, before[name], value)
	}
}

func (c comparison) lists(field string, before, after []any) {
	inner := field + "[]"
	oldIDs, oldHaveIDs := idsOf(before)
	newIDs, newHaveIDs := idsOf(after)
	if oldHaveIDs && newHaveIDs {
		c.listsWithIDs(inner, before, after, oldIDs, newIDs)
		return
	}
	if allText(before) && allText(after) {
		c.texts(inner, before, after)
		return
	}
	if len(before) != len(after) {
		c.add(inner, "筆數不同", fmt.Sprintf("%d → %d", len(before), len(after)))
	}
	for i := range min(len(before), len(after)) {
		c.values(inner, before[i], after[i])
	}
}

func (c comparison) texts(field string, before, after []any) {
	kept, stillThere := []any{}, []any{}
	for _, text := range before {
		if !slices.Contains(after, text) {
			c.add(field, rowGone, show(text))
			continue
		}
		kept = append(kept, text)
	}
	for _, text := range after {
		if !slices.Contains(before, text) {
			c.add(field, rowAdded, show(text))
			continue
		}
		stillThere = append(stillThere, text)
	}
	if !slices.Equal(kept, stillThere) {
		c.add(field, orderChanged, show(kept)+" → "+show(stillThere))
	}
}

func allText(list []any) bool {
	return !slices.ContainsFunc(list, func(item any) bool { _, ok := item.(string); return !ok })
}

func (c comparison) listsWithIDs(field string, before, after []any, oldIDs, newIDs []string) {
	kept := []string{}
	for i, id := range oldIDs {
		at := slices.Index(newIDs, id)
		if at < 0 {
			c.add(field, rowGone, "id "+id+" "+show(before[i]))
			continue
		}
		kept = append(kept, id)
		c.values(field, before[i], after[at])
	}
	stillThere := []string{}
	for i, id := range newIDs {
		if slices.Contains(oldIDs, id) {
			stillThere = append(stillThere, id)
			continue
		}
		c.add(field, rowAdded, "id "+id+" "+show(after[i]))
	}
	if !slices.Equal(kept, stillThere) {
		c.add(field, orderChanged, strings.Join(kept, ",")+" → "+strings.Join(stillThere, ","))
	}
}

func idsOf(list []any) ([]string, bool) {
	ids := make([]string, 0, len(list))
	for _, item := range list {
		object, ok := item.(map[string]any)
		if !ok {
			return nil, false
		}
		id, ok := object["id"].(json.Number)
		if !ok || slices.Contains(ids, id.String()) {
			return nil, false
		}
		ids = append(ids, id.String())
	}
	return ids, true
}

func show(value any) string {
	encoded, err := json.Marshal(value)
	if err != nil {
		return err.Error()
	}
	return shorten(string(encoded))
}

func shorten(text string) string {
	const limit = 120
	runes := []rune(strings.TrimSpace(text))
	if len(runes) <= limit {
		return string(runes)
	}
	return string(runes[:limit]) + "…"
}
