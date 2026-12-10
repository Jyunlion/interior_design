package linechat

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/anthropics/anthropic-sdk-go"
	"github.com/anthropics/anthropic-sdk-go/option"
)

const DefaultModel = "claude-haiku-5-5"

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
	response, err := c.client.Messages.New(ctx, params, c.fallbackOptions()...)
	if err != nil {
		return DayDigest{}, fmt.Errorf("claude request: %w", err)
	}
	switch response.StopReason {
	case anthropic.StopReasonRefusal:
		return DayDigest{}, errors.New("claude declined to summarize this chat")
	case anthropic.StopReasonMaxTokens:
		return DayDigest{}, errors.New("claude response was cut off")
	}
	var text strings.Builder
	for _, block := range response.Content {
		if textBlock, ok := block.AsAny().(anthropic.TextBlock); ok {
			text.WriteString(textBlock.Text)
		}
	}
	var digest DayDigest
	if err := json.Unmarshal([]byte(text.String()), &digest); err != nil {
		return DayDigest{}, fmt.Errorf("decode claude digest: %w", err)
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
