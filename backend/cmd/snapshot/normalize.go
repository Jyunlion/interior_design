package main

import (
	"bytes"
	"encoding/json"
	"strings"
)

var defaultVolatileKeys = []string{
	"exportedAt", "exported_at",
	"firstOpenedAt", "first_opened_at",
	"lastOpenedAt", "last_opened_at",
	"statementLastOpenedAt", "statement_last_opened_at",
	"scheduleLastOpenedAt", "schedule_last_opened_at",
	"lastExportAt", "lastAutoBackupAt",
	"requestId", "request_id",
	"backup_log",
}

var volatileTextPrefixes = []string{"DTSTAMP:"}

type envelope struct {
	Status int `json:"status"`
	Body   any `json:"body"`
}

const basePlaceholder = "{base-url}"

type normalizer struct {
	dropKeys map[string]bool
	baseURL  string
}

func newNormalizer(keys []string, baseURL string) normalizer {
	dropKeys := make(map[string]bool, len(keys))
	for _, key := range keys {
		if key = strings.TrimSpace(key); key != "" {
			dropKeys[key] = true
		}
	}
	return normalizer{dropKeys: dropKeys, baseURL: baseURL}
}

func (n normalizer) normalizeResponse(status int, contentType string, body []byte) ([]byte, error) {
	value, err := n.normalizeBody(contentType, body)
	if err != nil {
		return nil, err
	}
	var out bytes.Buffer
	encoder := json.NewEncoder(&out)
	encoder.SetEscapeHTML(false)
	encoder.SetIndent("", " ")
	if err := encoder.Encode(envelope{Status: status, Body: value}); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

func (n normalizer) normalizeBody(contentType string, body []byte) (any, error) {
	if len(bytes.TrimSpace(body)) == 0 {
		return nil, nil
	}
	if strings.Contains(contentType, "json") {
		value, err := decodeJSON(body)
		if err != nil {
			return nil, err
		}
		return n.normalizeValue(value), nil
	}
	return n.normalizeText(string(body)), nil
}

func decodeJSON(data []byte) (any, error) {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	var value any
	if err := decoder.Decode(&value); err != nil {
		return nil, err
	}
	return value, nil
}

func (n normalizer) normalizeValue(value any) any {
	switch typed := value.(type) {
	case map[string]any:
		for key, child := range typed {
			if n.dropKeys[key] {
				delete(typed, key)
				continue
			}
			typed[key] = n.normalizeValue(child)
		}
		return typed
	case []any:
		for i, child := range typed {
			typed[i] = n.normalizeValue(child)
		}
		return typed
	case string:
		return n.replaceBaseURL(typed)
	default:
		return value
	}
}

func (n normalizer) replaceBaseURL(text string) string {
	if n.baseURL == "" {
		return text
	}
	return strings.ReplaceAll(text, n.baseURL, basePlaceholder)
}

func (n normalizer) normalizeText(text string) []string {
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	kept := make([]string, 0, len(lines))
	for _, line := range lines {
		if hasVolatilePrefix(line) {
			continue
		}
		kept = append(kept, n.replaceBaseURL(line))
	}
	return kept
}

func hasVolatilePrefix(line string) bool {
	for _, prefix := range volatileTextPrefixes {
		if strings.HasPrefix(line, prefix) {
			return true
		}
	}
	return false
}
