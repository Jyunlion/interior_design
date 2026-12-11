package applog

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"testing"
)

func TestNewWritesCloudLoggingFields(t *testing.T) {
	cases := []struct {
		level slog.Level
		want  string
	}{
		{slog.LevelInfo, "INFO"},
		{slog.LevelWarn, "WARNING"},
		{slog.LevelError, "ERROR"},
	}
	for _, tc := range cases {
		var out bytes.Buffer
		logger := New(&out)
		logger.Log(t.Context(), tc.level, "hello", slog.Group("httpRequest", slog.String("requestMethod", "GET")))
		var line map[string]any
		if err := json.Unmarshal(out.Bytes(), &line); err != nil {
			t.Fatalf("not JSON: %q", out.String())
		}
		if line["severity"] != tc.want || line["message"] != "hello" {
			t.Fatalf("level %v: got %v", tc.level, line)
		}
		if _, ok := line["level"]; ok {
			t.Fatalf("level key kept: %v", line)
		}
		if _, ok := line["msg"]; ok {
			t.Fatalf("msg key kept: %v", line)
		}
		request, _ := line["httpRequest"].(map[string]any)
		if request["requestMethod"] != "GET" {
			t.Fatalf("httpRequest group: %v", line)
		}
	}
}
