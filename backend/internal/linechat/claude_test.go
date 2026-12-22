package linechat

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/anthropics/anthropic-sdk-go/option"
)

func fakeClaude(t *testing.T, stopReason, text string, captured *map[string]any, beta *string) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		if err := json.Unmarshal(raw, captured); err != nil {
			t.Errorf("request body: %v", err)
		}
		*beta = r.Header.Get("anthropic-beta")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-5",
			"stop_reason": stopReason,
			"content":     []map[string]any{{"type": "text", "text": text}},
			"usage":       map[string]any{"input_tokens": 10, "output_tokens": 10},
		})
	}))
	t.Cleanup(server.Close)
	return server
}

func dayRequest() DayRequest {
	return DayRequest{CaseName: "信義區林宅", Address: "台北市信義區", Date: "2026-12-09", Messages: []DayMessage{
		{ChatName: "陳小姐", Time: "09:30", Sender: "陳小姐", Body: "客廳想加一盞嵌燈"},
	}}
}

func TestClaudeSummarizerRequestAndResponse(t *testing.T) {
	var body map[string]any
	var beta string
	reply := `{"progress":["水電配管完成"],"issues":[" "],"decisions":[],"todos":["明天試水壓"],"changeCandidates":[{"title":"客廳加嵌燈","reason":"陳小姐提出"},{"title":"","reason":"x"}],"logText":" 水電配管完成 "}`
	server := fakeClaude(t, "end_turn", reply, &body, &beta)
	summarizer := NewClaudeSummarizer("test-key", "claude-opus-5-5", option.WithBaseURL(server.URL), option.WithMaxRetries(0))

	digest, err := summarizer.Summarize(t.Context(), dayRequest())
	if err != nil {
		t.Fatalf("summarize: %v", err)
	}
	if body["model"] != "claude-opus-5-5" || body["fallbacks"] != "default" || !strings.Contains(beta, "server-side-fallback") {
		t.Errorf("model/fallback not sent: model=%v fallbacks=%v beta=%q", body["model"], body["fallbacks"], beta)
	}
	outputConfig, _ := body["output_config"].(map[string]any)
	format, _ := outputConfig["format"].(map[string]any)
	if format["type"] != "json_schema" {
		t.Errorf("output_config = %v", body["output_config"])
	}
	messages, _ := json.Marshal(body["messages"])
	if !strings.Contains(string(messages), "信義區林宅") || !strings.Contains(string(messages), "客廳想加一盞嵌燈") {
		t.Errorf("transcript missing from request: %s", messages)
	}
	if len(digest.Issues) != 0 || len(digest.ChangeCandidates) != 1 || digest.LogText != "水電配管完成" {
		t.Errorf("digest not normalized: %#v", digest)
	}
}

func TestClaudeSummarizerDefaultsToHaikuWithoutFallback(t *testing.T) {
	var body map[string]any
	var beta string
	server := fakeClaude(t, "end_turn", `{"progress":[],"issues":[],"decisions":[],"todos":[],"changeCandidates":[],"logText":"x"}`, &body, &beta)
	summarizer := NewClaudeSummarizer("test-key", "", option.WithBaseURL(server.URL), option.WithMaxRetries(0))
	if _, err := summarizer.Summarize(t.Context(), dayRequest()); err != nil {
		t.Fatalf("summarize: %v", err)
	}
	if _, sent := body["fallbacks"]; sent || body["model"] != "claude-haiku-5-5" {
		t.Errorf("unexpected request: %v", body)
	}
}

func TestClaudeSummarizerRefusal(t *testing.T) {
	var body map[string]any
	var beta string
	server := fakeClaude(t, "refusal", "", &body, &beta)
	summarizer := NewClaudeSummarizer("test-key", "", option.WithBaseURL(server.URL), option.WithMaxRetries(0))
	if _, err := summarizer.Summarize(t.Context(), dayRequest()); err == nil {
		t.Fatal("expected an error for a refusal")
	}
}

func TestClaudeSummarizerResendsOnceWhenOutputMissesTheSchema(t *testing.T) {
	good := `{"progress":[],"issues":[],"decisions":[],"todos":[],"changeCandidates":[],"logText":"水電配管完成"}`
	cases := []struct {
		name      string
		stops     []string
		texts     []string
		wantError bool
	}{
		{"recovers", []string{"schema_enforcement_failed", "end_turn"}, []string{"", good}, false},
		{"gives up", []string{"schema_enforcement_failed", "end_turn"}, []string{"", `{"progress":`}, true},
	}
	for _, tt := range cases {
		t.Run(tt.name, func(t *testing.T) {
			requests := 0
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				index := min(requests, len(tt.stops)-1)
				requests++
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(map[string]any{
					"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-6",
					"stop_reason": tt.stops[index],
					"content":     []map[string]any{{"type": "text", "text": tt.texts[index]}},
					"usage":       map[string]any{"input_tokens": 10, "output_tokens": 10},
				})
			}))
			t.Cleanup(server.Close)
			summarizer := NewClaudeSummarizer("test-key", "claude-opus-5-6", option.WithBaseURL(server.URL), option.WithMaxRetries(0))
			digest, err := summarizer.Summarize(t.Context(), dayRequest())
			if (err != nil) != tt.wantError || requests != 2 {
				t.Fatalf("err = %v, requests = %d", err, requests)
			}
			if !tt.wantError && digest.LogText != "水電配管完成" {
				t.Errorf("digest = %+v", digest)
			}
		})
	}
}
