package linechat

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	DefaultGeminiModel   = "gemini-3.5-flash-lite"
	defaultGeminiBaseURL = "https://generativelanguage.googleapis.com/v1beta"
	geminiMinInterval    = 5 * time.Second
	geminiMaxAttempts    = 3
)

type GeminiSummarizer struct {
	apiKey   string
	model    string
	baseURL  string
	client   *http.Client
	interval time.Duration

	mu       sync.Mutex
	lastCall time.Time
}

type geminiPart struct {
	Text string `json:"text"`
}

type geminiContent struct {
	Role  string       `json:"role,omitempty"`
	Parts []geminiPart `json:"parts"`
}

type geminiRequest struct {
	SystemInstruction geminiContent          `json:"systemInstruction"`
	Contents          []geminiContent        `json:"contents"`
	GenerationConfig  geminiGenerationConfig `json:"generationConfig"`
}

type geminiGenerationConfig struct {
	ResponseMIMEType   string         `json:"responseMimeType"`
	ResponseJSONSchema map[string]any `json:"responseJsonSchema,omitempty"`
}

type geminiResponse struct {
	Candidates []struct {
		Content      geminiContent `json:"content"`
		FinishReason string        `json:"finishReason"`
	} `json:"candidates"`
	PromptFeedback struct {
		BlockReason string `json:"blockReason"`
	} `json:"promptFeedback"`
}

type geminiStatusError struct {
	status int
	body   string
}

func (e geminiStatusError) Error() string {
	return fmt.Sprintf("gemini returned %d: %s", e.status, e.body)
}

func NewGeminiSummarizer(apiKey, model string) *GeminiSummarizer {
	if model == "" {
		model = DefaultGeminiModel
	}
	return &GeminiSummarizer{
		apiKey:   apiKey,
		model:    model,
		baseURL:  defaultGeminiBaseURL,
		client:   &http.Client{Timeout: 2 * time.Minute},
		interval: geminiMinInterval,
	}
}

func (g *GeminiSummarizer) WithBaseURL(baseURL string) *GeminiSummarizer {
	g.baseURL = strings.TrimRight(baseURL, "/")
	return g
}

func (g *GeminiSummarizer) WithInterval(interval time.Duration) *GeminiSummarizer {
	g.interval = interval
	return g
}

func (g *GeminiSummarizer) Source() string {
	return SourceAI
}

func (g *GeminiSummarizer) Summarize(ctx context.Context, request DayRequest) (DayDigest, error) {
	payload := geminiRequest{
		SystemInstruction: geminiContent{Parts: []geminiPart{{Text: systemPrompt}}},
		Contents:          []geminiContent{{Role: "user", Parts: []geminiPart{{Text: transcript(request)}}}},
		GenerationConfig:  geminiGenerationConfig{ResponseMIMEType: "application/json", ResponseJSONSchema: digestSchema},
	}
	response, err := g.generate(ctx, payload)
	if rejectsSchema(err) {
		payload.GenerationConfig.ResponseJSONSchema = nil
		response, err = g.generate(ctx, payload)
	}
	if err != nil {
		return DayDigest{}, err
	}
	return decodeGeminiDigest(response)
}

func rejectsSchema(err error) bool {
	var statusErr geminiStatusError
	return errors.As(err, &statusErr) && statusErr.status == http.StatusBadRequest && strings.Contains(statusErr.body, "responseJsonSchema")
}

func (g *GeminiSummarizer) generate(ctx context.Context, payload geminiRequest) (geminiResponse, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return geminiResponse{}, fmt.Errorf("encode gemini request: %w", err)
	}
	var response geminiResponse
	for attempt := 1; ; attempt++ {
		response, err = g.call(ctx, body)
		var statusErr geminiStatusError
		retryable := errors.As(err, &statusErr) && (statusErr.status == http.StatusTooManyRequests || statusErr.status >= 500)
		if err == nil || !retryable || attempt == geminiMaxAttempts {
			break
		}
		if err := sleep(ctx, time.Duration(attempt)*g.interval*3); err != nil {
			return geminiResponse{}, err
		}
	}
	return response, err
}

func decodeGeminiDigest(response geminiResponse) (DayDigest, error) {
	if reason := response.PromptFeedback.BlockReason; reason != "" {
		return DayDigest{}, fmt.Errorf("gemini blocked the prompt: %s", reason)
	}
	if len(response.Candidates) == 0 {
		return DayDigest{}, errors.New("gemini returned no candidates")
	}
	candidate := response.Candidates[0]
	if candidate.FinishReason != "" && candidate.FinishReason != "STOP" {
		return DayDigest{}, fmt.Errorf("gemini stopped early: %s", candidate.FinishReason)
	}
	var text strings.Builder
	for _, part := range candidate.Content.Parts {
		text.WriteString(part.Text)
	}
	var digest DayDigest
	if err := json.Unmarshal([]byte(text.String()), &digest); err != nil {
		return DayDigest{}, fmt.Errorf("decode gemini digest: %w", err)
	}
	return normalize(digest), nil
}

func (g *GeminiSummarizer) call(ctx context.Context, body []byte) (geminiResponse, error) {
	if err := g.waitTurn(ctx); err != nil {
		return geminiResponse{}, err
	}
	endpoint := fmt.Sprintf("%s/models/%s:generateContent", g.baseURL, url.PathEscape(g.model))
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return geminiResponse{}, fmt.Errorf("gemini request: %w", err)
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("x-goog-api-key", g.apiKey)
	response, err := g.client.Do(request)
	if err != nil {
		return geminiResponse{}, fmt.Errorf("gemini request: %w", err)
	}
	defer func() { _ = response.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(response.Body, 1<<20))
	if err != nil {
		return geminiResponse{}, fmt.Errorf("read gemini response: %w", err)
	}
	if response.StatusCode != http.StatusOK {
		return geminiResponse{}, geminiStatusError{status: response.StatusCode, body: truncate(string(raw), 300)}
	}
	var decoded geminiResponse
	if err := json.Unmarshal(raw, &decoded); err != nil {
		return geminiResponse{}, fmt.Errorf("decode gemini response: %w", err)
	}
	return decoded, nil
}

func (g *GeminiSummarizer) waitTurn(ctx context.Context) error {
	g.mu.Lock()
	defer g.mu.Unlock()
	if wait := g.interval - time.Since(g.lastCall); wait > 0 {
		if err := sleep(ctx, wait); err != nil {
			return err
		}
	}
	g.lastCall = time.Now()
	return nil
}

func sleep(ctx context.Context, duration time.Duration) error {
	timer := time.NewTimer(duration)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

func truncate(text string, limit int) string {
	if len(text) <= limit {
		return text
	}
	return text[:limit]
}
