package linechat

import (
	"context"
	"fmt"
	"sort"
	"strings"
)

const (
	SourceAI    = "ai"
	SourcePlain = "plain"
)

type DayMessage struct {
	ChatName string `json:"chatName"`
	Time     string `json:"time"`
	Sender   string `json:"sender"`
	Body     string `json:"body"`
}

type DayRequest struct {
	CaseName string
	Address  string
	Date     string
	Messages []DayMessage
}

type ChangeCandidate struct {
	Title  string `json:"title"`
	Reason string `json:"reason"`
}

type DayDigest struct {
	Progress         []string          `json:"progress"`
	Issues           []string          `json:"issues"`
	Decisions        []string          `json:"decisions"`
	Todos            []string          `json:"todos"`
	ChangeCandidates []ChangeCandidate `json:"changeCandidates"`
	LogText          string            `json:"logText"`
}

type Summarizer interface {
	Source() string
	Summarize(ctx context.Context, request DayRequest) (DayDigest, error)
}

type PlainSummarizer struct{}

func (PlainSummarizer) Source() string {
	return SourcePlain
}

func (PlainSummarizer) Summarize(_ context.Context, request DayRequest) (DayDigest, error) {
	byChat := map[string][]DayMessage{}
	for _, message := range request.Messages {
		byChat[message.ChatName] = append(byChat[message.ChatName], message)
	}
	chats := make([]string, 0, len(byChat))
	for name := range byChat {
		chats = append(chats, name)
	}
	sort.Strings(chats)
	var builder strings.Builder
	for _, name := range chats {
		if builder.Len() > 0 {
			builder.WriteString("\n")
		}
		label := name
		if label == "" {
			label = "LINE 對話"
		}
		fmt.Fprintf(&builder, "【%s】\n", label)
		for _, message := range byChat[name] {
			fmt.Fprintf(&builder, "%s %s：%s\n", message.Time, message.Sender, oneLine(message.Body))
		}
	}
	return normalize(DayDigest{LogText: strings.TrimSpace(builder.String())}), nil
}

func oneLine(text string) string {
	return strings.Join(strings.Fields(text), " ")
}

func normalize(digest DayDigest) DayDigest {
	digest.Progress = nonEmpty(digest.Progress)
	digest.Issues = nonEmpty(digest.Issues)
	digest.Decisions = nonEmpty(digest.Decisions)
	digest.Todos = nonEmpty(digest.Todos)
	candidates := make([]ChangeCandidate, 0, len(digest.ChangeCandidates))
	for _, candidate := range digest.ChangeCandidates {
		candidate.Title = strings.TrimSpace(candidate.Title)
		candidate.Reason = strings.TrimSpace(candidate.Reason)
		if candidate.Title != "" {
			candidates = append(candidates, candidate)
		}
	}
	digest.ChangeCandidates = candidates
	digest.LogText = strings.TrimSpace(digest.LogText)
	return digest
}

func nonEmpty(items []string) []string {
	result := make([]string, 0, len(items))
	for _, item := range items {
		if trimmed := strings.TrimSpace(item); trimmed != "" {
			result = append(result, trimmed)
		}
	}
	return result
}
