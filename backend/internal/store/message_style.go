package store

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
)

type MessageVoice struct {
	Hello   string `json:"hello"`
	Title   string `json:"title"`
	You     string `json:"you"`
	Opening string `json:"opening"`
	Closing string `json:"closing"`
}

type MessageWords struct {
	Own     bool   `json:"own"`
	Opening string `json:"opening"`
	Closing string `json:"closing"`
}

type MessageKindWords struct {
	Quote           MessageWords `json:"quote"`
	ChangeOrder     MessageWords `json:"changeOrder"`
	Selection       MessageWords `json:"selection"`
	Payment         MessageWords `json:"payment"`
	PaymentReminder MessageWords `json:"paymentReminder"`
	Waiting         MessageWords `json:"waiting"`
	Visit           MessageWords `json:"visit"`
	VisitChange     MessageWords `json:"visitChange"`
}

type MessageStyle struct {
	Client MessageVoice     `json:"client"`
	Crew   MessageVoice     `json:"crew"`
	Kinds  MessageKindWords `json:"kinds"`
}

const (
	maxMessageOpening = 40
	maxMessageClosing = 60
)

var (
	messageHellos = []string{"", "你好", "哈囉", "嗨"}
	messageTitles = []string{"", "大哥", "老闆", "none"}
	messageYous   = []string{"", "你"}

	messageLinkPattern   = regexp.MustCompile(`(?i)https?:|www\.|line\.me|\.(com|tw|net|org|app)\b`)
	messageAmountPattern = regexp.MustCompile(`(?i)(nt)?[$＄]\s*[0-9０-９]|[0-9０-９][0-9０-９,，.]*\s*(元|塊|萬)`)
)

func (s *MessageStyle) Scan(value any) error {
	*s = MessageStyle{}
	text, ok := value.(string)
	if !ok {
		return fmt.Errorf("message style is %T, not text", value)
	}
	if text == "" {
		return nil
	}
	return json.Unmarshal([]byte(text), s)
}

func (s MessageStyle) Value() (driver.Value, error) {
	if s == (MessageStyle{}) {
		return "", nil
	}
	text, err := json.Marshal(s)
	return string(text), err
}

func normalizeSentence(text string, longest int) (string, error) {
	text = strings.TrimSpace(strings.ReplaceAll(text, "\r\n", "\n"))
	switch {
	case utf8.RuneCountInString(text) > longest:
		return "", fmt.Errorf("%w: message words are longer than %d characters", ErrInvalid, longest)
	case messageLinkPattern.MatchString(text):
		return "", fmt.Errorf("%w: message words cannot hold a link", ErrInvalid)
	case messageAmountPattern.MatchString(text):
		return "", fmt.Errorf("%w: message words cannot hold an amount", ErrInvalid)
	}
	return text, nil
}

func normalizeSentences(opening, closing *string) error {
	var err error
	if *opening, err = normalizeSentence(*opening, maxMessageOpening); err != nil {
		return err
	}
	*closing, err = normalizeSentence(*closing, maxMessageClosing)
	return err
}

func normalizeVoice(voice *MessageVoice, titles []string) error {
	if !slices.Contains(messageHellos, voice.Hello) || !slices.Contains(titles, voice.Title) || !slices.Contains(messageYous, voice.You) {
		return fmt.Errorf("%w: unknown way of addressing", ErrInvalid)
	}
	return normalizeSentences(&voice.Opening, &voice.Closing)
}

func normalizeMessageStyle(style MessageStyle) (MessageStyle, error) {
	if err := normalizeVoice(&style.Client, []string{""}); err != nil {
		return MessageStyle{}, err
	}
	if err := normalizeVoice(&style.Crew, messageTitles); err != nil {
		return MessageStyle{}, err
	}
	kinds := &style.Kinds
	for _, words := range []*MessageWords{&kinds.Quote, &kinds.ChangeOrder, &kinds.Selection, &kinds.Payment, &kinds.PaymentReminder, &kinds.Waiting, &kinds.Visit, &kinds.VisitChange} {
		if !words.Own {
			*words = MessageWords{}
			continue
		}
		if err := normalizeSentences(&words.Opening, &words.Closing); err != nil {
			return MessageStyle{}, err
		}
	}
	return style, nil
}

func (s *Store) MessageStyle(ctx context.Context) (MessageStyle, error) {
	var style MessageStyle
	err := s.db.QueryRowContext(ctx, `SELECT message_style FROM studio_profile WHERE id = 1`).Scan(&style)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return MessageStyle{}, fmt.Errorf("get message style: %w", err)
	}
	return style, nil
}
