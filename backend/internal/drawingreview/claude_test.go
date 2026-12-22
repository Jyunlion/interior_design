package drawingreview

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/anthropics/anthropic-sdk-go/option"
)

type reply struct {
	status     int
	stopReason string
	text       string
	errorType  string
	message    string
}

type fakeClaude struct {
	replies []reply
	bodies  []string
	beta    string
}

func (f *fakeClaude) reviewer(t *testing.T, model string) *ClaudeReviewer {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		next := f.replies[min(len(f.bodies), len(f.replies)-1)]
		f.bodies = append(f.bodies, string(raw))
		f.beta = r.Header.Get("anthropic-beta")
		w.Header().Set("Content-Type", "application/json")
		if next.status != 0 {
			w.WriteHeader(next.status)
			_ = json.NewEncoder(w).Encode(map[string]any{"type": "error", "error": map[string]any{"type": next.errorType, "message": next.message}})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"id": "msg_1", "type": "message", "role": "assistant", "model": DefaultModel, "stop_reason": next.stopReason,
			"content": []map[string]any{{"type": "thinking", "thinking": "", "signature": "s"}, {"type": "text", "text": next.text}},
			"usage":   map[string]any{"input_tokens": 10, "output_tokens": 10},
		})
	}))
	t.Cleanup(server.Close)
	return NewClaudeReviewer("test-key", model, option.WithBaseURL(server.URL), option.WithMaxRetries(0))
}

const goodReply = `{"summary":"兩房平面圖","items":[
	{"audience":"client","kind":"confirm","area":"主臥","title":" 長輩夜間起身需要扶手嗎？ ","reason":"需求提到長輩同住"},
	{"audience":"boss","kind":"confirm","area":"","title":"不認得的對象","reason":""},
	{"audience":"self","kind":"improve","area":"玄關","title":" ","reason":"空白標題"}]}`

func planRequest() Request {
	return Request{
		Title: "平面配置圖", Focus: "收納", MediaType: "image/png", Data: []byte("png"), AreaPing: 28.5,
		Needs:        "長輩同住",
		QuoteItems:   []QuoteItem{{Trade: "木作", Name: "電視牆", Quantity: "1 式"}},
		ClientItems:  []string{"冰箱"},
		Measurements: []Measurement{{Name: "客廳", LengthCm: 520, WidthCm: 380, HeightCm: 280}},
	}
}

func TestReviewSendsDrawingWithCaseContextAndNormalizesItems(t *testing.T) {
	fake := &fakeClaude{replies: []reply{{stopReason: "end_turn", text: goodReply}}}
	review, err := fake.reviewer(t, "").Review(t.Context(), planRequest())
	if err != nil {
		t.Fatal(err)
	}
	if len(review.Items) != 1 || review.Items[0].Title != "長輩夜間起身需要扶手嗎？" || review.Items[0].Audience != AudienceClient {
		t.Fatalf("review = %+v", review)
	}
	body := fake.bodies[0]
	for _, want := range []string{`"model":"claude-opus-5-6"`, `"fallbacks":"default"`, `"type":"image"`, `"effort":"medium"`, `"json_schema"`, "長輩同住", "電視牆", "冰箱", "520 x 380 cm", "28.5 坪", "收納"} {
		if !strings.Contains(body, want) {
			t.Errorf("request misses %s", want)
		}
	}
	if !strings.Contains(fake.beta, "server-side-fallback") {
		t.Errorf("beta header = %q", fake.beta)
	}
}

func TestReviewSendsPDFAsDocument(t *testing.T) {
	fake := &fakeClaude{replies: []reply{{stopReason: "end_turn", text: goodReply}}}
	request := planRequest()
	request.MediaType = "application/pdf"
	if _, err := fake.reviewer(t, "claude-sonnet-5-6").Review(t.Context(), request); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(fake.bodies[0], `"type":"document"`) || strings.Contains(fake.bodies[0], "fallbacks") {
		t.Errorf("unexpected request %s", fake.bodies[0])
	}
}

func TestReviewResendsOnceWhenOutputMissesTheSchema(t *testing.T) {
	fake := &fakeClaude{replies: []reply{{stopReason: "schema_enforcement_failed"}, {stopReason: "end_turn", text: goodReply}}}
	review, err := fake.reviewer(t, "").Review(t.Context(), planRequest())
	if err != nil || len(review.Items) != 1 || len(fake.bodies) != 2 {
		t.Fatalf("review = %+v, err = %v, requests = %d", review, err, len(fake.bodies))
	}
	broken := &fakeClaude{replies: []reply{{stopReason: "end_turn", text: `{"summary":`}}}
	if _, err := broken.reviewer(t, "").Review(t.Context(), planRequest()); err == nil || len(broken.bodies) != 2 {
		t.Fatalf("err = %v, requests = %d", err, len(broken.bodies))
	}
}

func TestReviewClassifiesFailures(t *testing.T) {
	cases := []struct {
		name  string
		reply reply
		want  error
	}{
		{"billing status", reply{status: 402, errorType: "billing_error", message: "x"}, ErrOutOfCredit},
		{"credit message", reply{status: 400, errorType: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API."}, ErrOutOfCredit},
		{"bad key", reply{status: 401, errorType: "authentication_error", message: "invalid x-api-key"}, ErrBadKey},
		{"rate limit", reply{status: 429, errorType: "rate_limit_error", message: "slow down"}, ErrBusy},
		{"overloaded", reply{status: 529, errorType: "overloaded_error", message: "busy"}, ErrBusy},
		{"bad file", reply{status: 400, errorType: "invalid_request_error", message: "could not process image"}, ErrRejected},
		{"refusal", reply{stopReason: "refusal"}, ErrRejected},
	}
	for _, tt := range cases {
		t.Run(tt.name, func(t *testing.T) {
			fake := &fakeClaude{replies: []reply{tt.reply}}
			if _, err := fake.reviewer(t, "").Review(t.Context(), planRequest()); !errors.Is(err, tt.want) {
				t.Fatalf("err = %v, want %v", err, tt.want)
			}
		})
	}
}
