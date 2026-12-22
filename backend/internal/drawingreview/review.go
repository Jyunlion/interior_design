package drawingreview

import (
	"context"
	"errors"
	"strings"
)

type Audience string

const (
	AudienceClient Audience = "client"
	AudienceCrew   Audience = "crew"
	AudienceSelf   Audience = "self"
)

type Kind string

const (
	KindImprove Kind = "improve"
	KindConfirm Kind = "confirm"
)

const (
	maxItems       = 15
	maxTitleRunes  = 120
	maxAreaRunes   = 30
	maxReasonRunes = 400
	maxSummary     = 600
)

var (
	ErrOutOfCredit = errors.New("the AI account has no credit left")
	ErrBadKey      = errors.New("the AI key was rejected")
	ErrBusy        = errors.New("the AI service is busy")
	ErrRejected    = errors.New("the AI could not process this drawing")
)

type Request struct {
	Title        string
	Note         string
	Focus        string
	MediaType    string
	Data         []byte
	AreaPing     float64
	HouseType    string
	Needs        string
	CaseNotes    string
	QuoteItems   []QuoteItem
	ClientItems  []string
	Measurements []Measurement
}

type QuoteItem struct {
	Trade      string
	Name       string
	Quantity   string
	BrandModel string
	Note       string
}

type Measurement struct {
	Name     string
	LengthCm int
	WidthCm  int
	HeightCm int
	Note     string
}

type Review struct {
	Summary string `json:"summary"`
	Items   []Item `json:"items"`
}

type Item struct {
	Audience Audience `json:"audience"`
	Kind     Kind     `json:"kind"`
	Area     string   `json:"area"`
	Title    string   `json:"title"`
	Reason   string   `json:"reason"`
}

type Reviewer interface {
	Review(ctx context.Context, request Request) (Review, error)
	Model() string
}

func normalize(review Review) Review {
	result := Review{Summary: clip(review.Summary, maxSummary), Items: []Item{}}
	for _, item := range review.Items {
		item.Title = clip(item.Title, maxTitleRunes)
		item.Area = clip(item.Area, maxAreaRunes)
		item.Reason = clip(item.Reason, maxReasonRunes)
		if item.Title == "" || !item.Audience.valid() || !item.Kind.valid() {
			continue
		}
		result.Items = append(result.Items, item)
		if len(result.Items) == maxItems {
			break
		}
	}
	return result
}

func (audience Audience) valid() bool {
	return audience == AudienceClient || audience == AudienceCrew || audience == AudienceSelf
}

func (kind Kind) valid() bool {
	return kind == KindImprove || kind == KindConfirm
}

func clip(text string, limit int) string {
	runes := []rune(strings.TrimSpace(text))
	if len(runes) <= limit {
		return string(runes)
	}
	return string(runes[:limit-1]) + "…"
}
