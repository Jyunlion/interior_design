package linechat

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func geminiReply(text, finishReason string) map[string]any {
	return map[string]any{"candidates": []map[string]any{{
		"content":      map[string]any{"role": "model", "parts": []map[string]any{{"text": text}}},
		"finishReason": finishReason,
	}}}
}

func TestGeminiSummarizerRequestRetryAndResponse(t *testing.T) {
	var calls atomic.Int32
	var body map[string]any
	var path, apiKey string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if calls.Add(1) == 1 {
			w.WriteHeader(http.StatusTooManyRequests)
			return
		}
		path, apiKey = r.URL.Path, r.Header.Get("x-goog-api-key")
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &body)
		_ = json.NewEncoder(w).Encode(geminiReply(`{"progress":["拆除完成"],"issues":[],"decisions":[],"todos":[],"changeCandidates":[],"logText":"拆除完成"}`, "STOP"))
	}))
	t.Cleanup(server.Close)
	summarizer := NewGeminiSummarizer("gem-key", "").WithBaseURL(server.URL).WithInterval(0)

	digest, err := summarizer.Summarize(t.Context(), dayRequest())
	if err != nil {
		t.Fatalf("summarize: %v", err)
	}
	if calls.Load() != 2 {
		t.Errorf("calls = %d, want a retry after 429", calls.Load())
	}
	if path != "/models/"+DefaultGeminiModel+":generateContent" || apiKey != "gem-key" {
		t.Errorf("path=%q key=%q", path, apiKey)
	}
	config, _ := body["generationConfig"].(map[string]any)
	if config["responseMimeType"] != "application/json" || config["responseJsonSchema"] == nil {
		t.Errorf("generationConfig = %v", config)
	}
	contents, _ := json.Marshal(body["contents"])
	if !strings.Contains(string(contents), "客廳想加一盞嵌燈") {
		t.Errorf("transcript missing: %s", contents)
	}
	if digest.LogText != "拆除完成" || len(digest.Progress) != 1 {
		t.Errorf("digest = %#v", digest)
	}
}

func TestGeminiSummarizerErrors(t *testing.T) {
	cases := map[string]any{
		"blocked":   map[string]any{"promptFeedback": map[string]any{"blockReason": "SAFETY"}},
		"cut off":   geminiReply(`{"progress":[`, "MAX_TOKENS"),
		"no answer": map[string]any{"candidates": []any{}},
		"bad json":  geminiReply("not json", "STOP"),
	}
	for name, reply := range cases {
		t.Run(name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				_ = json.NewEncoder(w).Encode(reply)
			}))
			t.Cleanup(server.Close)
			summarizer := NewGeminiSummarizer("k", "").WithBaseURL(server.URL).WithInterval(0)
			if _, err := summarizer.Summarize(t.Context(), dayRequest()); err == nil {
				t.Fatal("expected an error")
			}
		})
	}
}

func TestGeminiSummarizerDoesNotRetryBadRequest(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		http.Error(w, `{"error":{"message":"API key not valid"}}`, http.StatusBadRequest)
	}))
	t.Cleanup(server.Close)
	summarizer := NewGeminiSummarizer("k", "").WithBaseURL(server.URL).WithInterval(0)
	if _, err := summarizer.Summarize(t.Context(), dayRequest()); err == nil || calls.Load() != 1 {
		t.Fatalf("err=%v calls=%d", err, calls.Load())
	}
}

func TestGeminiSummarizerRetriesWithoutSchemaWhenRejected(t *testing.T) {
	var schemas []bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		var body map[string]map[string]any
		_ = json.Unmarshal(raw, &body)
		_, hasSchema := body["generationConfig"]["responseJsonSchema"]
		schemas = append(schemas, hasSchema)
		if hasSchema {
			http.Error(w, `{"error":{"message":"Invalid JSON payload received. Unknown name \"responseJsonSchema\""}}`, http.StatusBadRequest)
			return
		}
		_ = json.NewEncoder(w).Encode(geminiReply(`{"progress":[],"issues":[],"decisions":[],"todos":[],"changeCandidates":[],"logText":"ok"}`, "STOP"))
	}))
	t.Cleanup(server.Close)
	summarizer := NewGeminiSummarizer("k", "").WithBaseURL(server.URL).WithInterval(0)
	digest, err := summarizer.Summarize(t.Context(), dayRequest())
	if err != nil || digest.LogText != "ok" || len(schemas) != 2 || !schemas[0] || schemas[1] {
		t.Fatalf("digest=%#v err=%v schemas=%v", digest, err, schemas)
	}
}
