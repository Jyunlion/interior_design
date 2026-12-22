package linechat

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/anthropics/anthropic-sdk-go"
	"github.com/anthropics/anthropic-sdk-go/option"
)

const (
	DefaultModel   = "claude-haiku-5-5"
	schemaAttempts = 2
)

const stopReasonSchemaFailed anthropic.StopReason = "schema_enforcement_failed"

var errSchema = errors.New("claude digest did not match the schema")

type ClaudeSummarizer struct {
	client anthropic.Client
	model  string
}

func NewClaudeSummarizer(apiKey, model string, opts ...option.RequestOption) *ClaudeSummarizer {
	if model == "" {
		model = DefaultModel
	}
	opts = append([]option.RequestOption{option.WithAPIKey(apiKey), option.WithRequestTimeout(4 * time.Minute)}, opts...)
	return &ClaudeSummarizer{client: anthropic.NewClient(opts...), model: model}
}

func (c *ClaudeSummarizer) Source() string {
	return SourceAI
}

func (c *ClaudeSummarizer) Summarize(ctx context.Context, request DayRequest) (DayDigest, error) {
	params := anthropic.MessageNewParams{
		Model:     anthropic.Model(c.model),
		MaxTokens: 16000,
		System:    []anthropic.TextBlockParam{{Text: systemPrompt}},
		Messages: []anthropic.MessageParam{
			anthropic.NewUserMessage(anthropic.NewTextBlock(transcript(request))),
		},
		OutputConfig: anthropic.OutputConfigParam{
			Format: anthropic.JSONOutputFormatParam{Schema: digestSchema},
		},
	}
	var err error
	for range schemaAttempts {
		var digest DayDigest
		digest, err = c.send(ctx, params)
		if !errors.Is(err, errSchema) {
			return digest, err
		}
	}
	return DayDigest{}, err
}

func (c *ClaudeSummarizer) send(ctx context.Context, params anthropic.MessageNewParams) (DayDigest, error) {
	response, err := c.client.Messages.New(ctx, params, c.fallbackOptions()...)
	if err != nil {
		return DayDigest{}, fmt.Errorf("claude request: %w", err)
	}
	slog.Info("claude usage", "feature", "line digest", "model", response.Model, "input_tokens", response.Usage.InputTokens, "output_tokens", response.Usage.OutputTokens)
	switch response.StopReason {
	case anthropic.StopReasonRefusal:
		return DayDigest{}, errors.New("claude declined to summarize this chat")
	case anthropic.StopReasonMaxTokens:
		return DayDigest{}, errors.New("claude response was cut off")
	case stopReasonSchemaFailed:
		return DayDigest{}, errSchema
	}
	var text strings.Builder
	for _, block := range response.Content {
		if textBlock, ok := block.AsAny().(anthropic.TextBlock); ok {
			text.WriteString(textBlock.Text)
		}
	}
	var digest DayDigest
	if err := json.Unmarshal([]byte(text.String()), &digest); err != nil {
		return DayDigest{}, fmt.Errorf("%w: %w", errSchema, err)
	}
	return normalize(digest), nil
}

func (c *ClaudeSummarizer) fallbackOptions() []option.RequestOption {
	if !strings.HasPrefix(c.model, "claude-opus-5") && !strings.HasPrefix(c.model, "claude-fable-5") {
		return nil
	}
	return []option.RequestOption{
		option.WithHeaderAdd("anthropic-beta", "server-side-fallback-2026-07-01"),
		option.WithJSONSet("fallbacks", "default"),
	}
}
