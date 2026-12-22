package drawingreview

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/anthropics/anthropic-sdk-go"
	"github.com/anthropics/anthropic-sdk-go/option"
)

const (
	DefaultModel = "claude-opus-5-6"

	pdfMediaType         = "application/pdf"
	maxOutputTokens      = 16000
	schemaAttempts       = 2
	requestTimeout       = 4 * time.Minute
	creditBalanceMessage = "credit balance"
	fallbackBeta         = "server-side-fallback-2026-07-01"
	statusOverloaded     = 529
)

const stopReasonSchemaFailed anthropic.StopReason = "schema_enforcement_failed"

var errSchema = errors.New("claude response did not match the schema")

type ClaudeReviewer struct {
	client anthropic.Client
	model  string
}

func NewClaudeReviewer(apiKey, model string, opts ...option.RequestOption) *ClaudeReviewer {
	if model == "" {
		model = DefaultModel
	}
	opts = append([]option.RequestOption{option.WithAPIKey(apiKey), option.WithRequestTimeout(requestTimeout), option.WithMaxRetries(1)}, opts...)
	return &ClaudeReviewer{client: anthropic.NewClient(opts...), model: model}
}

func (c *ClaudeReviewer) Model() string {
	return c.model
}

func (c *ClaudeReviewer) Review(ctx context.Context, request Request) (Review, error) {
	params := anthropic.MessageNewParams{
		Model:     anthropic.Model(c.model),
		MaxTokens: maxOutputTokens,
		System:    []anthropic.TextBlockParam{{Text: systemPrompt}},
		Messages: []anthropic.MessageParam{
			anthropic.NewUserMessage(drawingBlock(request), anthropic.NewTextBlock(caseContext(request))),
		},
		OutputConfig: anthropic.OutputConfigParam{
			Effort: anthropic.OutputConfigEffortMedium,
			Format: anthropic.JSONOutputFormatParam{Schema: reviewSchema()},
		},
	}
	var err error
	for range schemaAttempts {
		var review Review
		review, err = c.send(ctx, params)
		if !errors.Is(err, errSchema) {
			return review, err
		}
	}
	return Review{}, err
}

func drawingBlock(request Request) anthropic.ContentBlockParamUnion {
	encoded := base64.StdEncoding.EncodeToString(request.Data)
	if request.MediaType == pdfMediaType {
		return anthropic.NewDocumentBlock(anthropic.Base64PDFSourceParam{Data: encoded})
	}
	return anthropic.NewImageBlockBase64(request.MediaType, encoded)
}

func (c *ClaudeReviewer) send(ctx context.Context, params anthropic.MessageNewParams) (Review, error) {
	response, err := c.client.Messages.New(ctx, params, c.fallbackOptions()...)
	if err != nil {
		return Review{}, classify(err)
	}
	slog.Info("claude usage", "feature", "drawing review", "model", response.Model, "input_tokens", response.Usage.InputTokens, "output_tokens", response.Usage.OutputTokens)
	switch response.StopReason {
	case anthropic.StopReasonRefusal:
		return Review{}, fmt.Errorf("%w: refused", ErrRejected)
	case anthropic.StopReasonMaxTokens:
		return Review{}, errors.New("claude response was cut off")
	case stopReasonSchemaFailed:
		return Review{}, errSchema
	}
	text := ""
	for _, block := range response.Content {
		if textBlock, ok := block.AsAny().(anthropic.TextBlock); ok {
			text = textBlock.Text
		}
	}
	var review Review
	if err := json.Unmarshal([]byte(text), &review); err != nil {
		return Review{}, fmt.Errorf("%w: %w", errSchema, err)
	}
	return normalize(review), nil
}

func classify(err error) error {
	var apiErr *anthropic.Error
	if !errors.As(err, &apiErr) {
		return fmt.Errorf("claude request: %w", err)
	}
	var kind error
	switch {
	case apiErr.StatusCode == http.StatusPaymentRequired, strings.Contains(strings.ToLower(apiErr.RawJSON()), creditBalanceMessage):
		kind = ErrOutOfCredit
	case apiErr.StatusCode == http.StatusUnauthorized, apiErr.StatusCode == http.StatusForbidden:
		kind = ErrBadKey
	case apiErr.StatusCode == http.StatusTooManyRequests, apiErr.StatusCode == statusOverloaded:
		kind = ErrBusy
	case apiErr.StatusCode == http.StatusBadRequest, apiErr.StatusCode == http.StatusRequestEntityTooLarge:
		kind = ErrRejected
	default:
		return fmt.Errorf("claude request: %w", err)
	}
	return fmt.Errorf("%w: %w", kind, err)
}

func (c *ClaudeReviewer) fallbackOptions() []option.RequestOption {
	if !strings.HasPrefix(c.model, "claude-opus-5") && !strings.HasPrefix(c.model, "claude-fable-5") {
		return nil
	}
	return []option.RequestOption{
		option.WithHeaderAdd("anthropic-beta", fallbackBeta),
		option.WithJSONSet("fallbacks", "default"),
	}
}
