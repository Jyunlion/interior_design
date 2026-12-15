package main

import (
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"sort"
	"strconv"
)

type difference struct {
	file   string
	path   string
	before string
	after  string
}

func (d difference) String() string {
	if d.path == "" {
		return fmt.Sprintf("%s: %s", d.file, d.before)
	}
	return fmt.Sprintf("%s %s: %s -> %s", d.file, d.path, d.before, d.after)
}

func compareDirs(before, after string, limitPerFile int) ([]difference, error) {
	beforeFiles, err := snapshotFiles(before)
	if err != nil {
		return nil, err
	}
	afterFiles, err := snapshotFiles(after)
	if err != nil {
		return nil, err
	}
	names := map[string]bool{}
	for name := range beforeFiles {
		names[name] = true
	}
	for name := range afterFiles {
		names[name] = true
	}
	sorted := make([]string, 0, len(names))
	for name := range names {
		sorted = append(sorted, name)
	}
	slices.Sort(sorted)
	beforeRoot, err := os.OpenRoot(before)
	if err != nil {
		return nil, err
	}
	defer func() { _ = beforeRoot.Close() }()
	afterRoot, err := os.OpenRoot(after)
	if err != nil {
		return nil, err
	}
	defer func() { _ = afterRoot.Close() }()
	var differences []difference
	for _, name := range sorted {
		if !beforeFiles[name] {
			differences = append(differences, difference{file: name, before: "only in " + after})
			continue
		}
		if !afterFiles[name] {
			differences = append(differences, difference{file: name, before: "only in " + before})
			continue
		}
		found, err := compareFiles(beforeRoot, afterRoot, filepath.FromSlash(name), limitPerFile)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", name, err)
		}
		for _, d := range found {
			d.file = name
			differences = append(differences, d)
		}
	}
	return differences, nil
}

func snapshotFiles(dir string) (map[string]bool, error) {
	files := map[string]bool{}
	err := filepath.WalkDir(dir, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() || filepath.Ext(path) != ".json" {
			return err
		}
		relative, err := filepath.Rel(dir, path)
		if err != nil {
			return err
		}
		files[filepath.ToSlash(relative)] = true
		return nil
	})
	return files, err
}

func compareFiles(before, after *os.Root, name string, limit int) ([]difference, error) {
	beforeData, err := before.ReadFile(name)
	if err != nil {
		return nil, err
	}
	afterData, err := after.ReadFile(name)
	if err != nil {
		return nil, err
	}
	if string(beforeData) == string(afterData) {
		return nil, nil
	}
	beforeValue, err := decodeJSON(beforeData)
	if err != nil {
		return nil, err
	}
	afterValue, err := decodeJSON(afterData)
	if err != nil {
		return nil, err
	}
	return diffValues(beforeValue, afterValue, limit), nil
}

func diffValues(before, after any, limit int) []difference {
	collector := &diffCollector{limit: limit}
	collector.walk("$", before, after)
	if collector.skipped > 0 {
		collector.found = append(collector.found, difference{path: "$", before: fmt.Sprintf("%d more differences", collector.skipped), after: "not listed"})
	}
	return collector.found
}

type diffCollector struct {
	limit   int
	found   []difference
	skipped int
}

func (c *diffCollector) add(path string, before, after any) {
	if c.limit > 0 && len(c.found) >= c.limit {
		c.skipped++
		return
	}
	c.found = append(c.found, difference{path: path, before: describe(before), after: describe(after)})
}

func (c *diffCollector) walk(path string, before, after any) {
	switch b := before.(type) {
	case map[string]any:
		a, ok := after.(map[string]any)
		if !ok {
			c.add(path, before, after)
			return
		}
		for _, key := range unionKeys(b, a) {
			beforeChild, inBefore := b[key]
			afterChild, inAfter := a[key]
			childPath := path + "." + key
			switch {
			case !inBefore:
				c.add(childPath, missing{}, afterChild)
			case !inAfter:
				c.add(childPath, beforeChild, missing{})
			default:
				c.walk(childPath, beforeChild, afterChild)
			}
		}
	case []any:
		a, ok := after.([]any)
		if !ok {
			c.add(path, before, after)
			return
		}
		if len(b) != len(a) {
			c.add(path+".length", len(b), len(a))
		}
		for i := range min(len(b), len(a)) {
			c.walk(path+"["+strconv.Itoa(i)+"]", b[i], a[i])
		}
	default:
		if !reflect.DeepEqual(before, after) {
			c.add(path, before, after)
		}
	}
}

type missing struct{}

func unionKeys(a, b map[string]any) []string {
	keys := make([]string, 0, len(a)+len(b))
	for key := range a {
		keys = append(keys, key)
	}
	for key := range b {
		if _, ok := a[key]; !ok {
			keys = append(keys, key)
		}
	}
	sort.Strings(keys)
	return keys
}

func describe(value any) string {
	switch typed := value.(type) {
	case missing:
		return "(missing)"
	case map[string]any:
		return fmt.Sprintf("{object with %d keys}", len(typed))
	case []any:
		return fmt.Sprintf("[array of %d]", len(typed))
	case string:
		return truncate(strconv.Quote(typed), 120)
	default:
		return truncate(fmt.Sprint(typed), 120)
	}
}

func truncate(text string, limit int) string {
	runes := []rune(text)
	if len(runes) <= limit {
		return text
	}
	return string(runes[:limit]) + "…"
}

func writeDifferences(out io.Writer, differences []difference) {
	for _, d := range differences {
		_, _ = fmt.Fprintln(out, d.String())
	}
}
