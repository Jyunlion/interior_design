package linechat

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

var ErrNoMessages = errors.New("no LINE messages found")

type Message struct {
	Date   string `json:"date"`
	Time   string `json:"time"`
	Sender string `json:"sender"`
	Body   string `json:"body"`
}

type Chat struct {
	Name     string
	Messages []Message
}

var (
	headerPattern      = regexp.MustCompile(`^\[LINE\]\s*(?:與)?(.+?)的聊天(?:記錄|紀錄)?\s*$`)
	englishHeader      = regexp.MustCompile(`^\[LINE\]\s*Chat history (?:with|in) (.+?)\s*$`)
	isoDatePattern     = regexp.MustCompile(`^(\d{4})[/.\-](\d{1,2})[/.\-](\d{1,2})(?:\s*[（(][^）)]*[）)]|\s+\S+)?$`)
	englishDatePattern = regexp.MustCompile(`^[A-Za-z]{3},\s*(\d{1,2})/(\d{1,2})/(\d{4})$`)
	messagePattern     = regexp.MustCompile(`^(上午|下午|AM|PM)?\s*(\d{1,2}):(\d{2})\s*(AM|PM)?\t(.*)$`)
)

type parser struct {
	chat        Chat
	currentDate string
	openQuote   bool
}

func Parse(text string) (Chat, error) {
	p := &parser{}
	text = strings.TrimPrefix(text, "\uFEFF")
	lines := strings.Split(text, "\n")
	for i := range lines {
		lines[i] = strings.TrimRight(lines[i], "\r")
	}
	for i, line := range lines {
		p.consume(line, lines[i+1:])
	}
	p.closeLast()
	if len(p.chat.Messages) == 0 {
		return Chat{}, ErrNoMessages
	}
	return p.chat, nil
}

func (p *parser) consume(line string, following []string) {
	trimmed := strings.TrimSpace(line)
	if p.chat.Name == "" && len(p.chat.Messages) == 0 {
		if name := headerName(trimmed); name != "" {
			p.chat.Name = name
			return
		}
	}
	if !p.openQuote {
		if date, ok := parseDate(trimmed); ok {
			p.closeLast()
			p.currentDate = date
			return
		}
	}
	if match := messagePattern.FindStringSubmatch(line); match != nil && p.currentDate != "" {
		p.closeLast()
		p.addMessage(match, following)
		return
	}
	p.appendContinuation(line)
}

func (p *parser) addMessage(match, following []string) {
	clock, ok := clockTime(match[1]+match[4], match[2], match[3])
	if !ok {
		return
	}
	sender, body, hasSender := strings.Cut(match[5], "\t")
	if !hasSender {
		return
	}
	p.chat.Messages = append(p.chat.Messages, Message{Date: p.currentDate, Time: clock, Sender: strings.TrimSpace(sender), Body: body})
	p.openQuote = strings.HasPrefix(body, `"`) && !closesQuote(body[1:]) && quoteClosesIn(following)
}

func (p *parser) appendContinuation(line string) {
	if len(p.chat.Messages) == 0 || p.currentDate == "" {
		return
	}
	if strings.TrimSpace(line) == "" && !p.openQuote {
		return
	}
	last := &p.chat.Messages[len(p.chat.Messages)-1]
	last.Body += "\n" + line
	if p.openQuote && closesQuote(line) {
		p.openQuote = false
	}
}

func (p *parser) closeLast() {
	p.openQuote = false
	if len(p.chat.Messages) == 0 {
		return
	}
	last := &p.chat.Messages[len(p.chat.Messages)-1]
	body := strings.TrimSpace(last.Body)
	if strings.Contains(body, "\n") && len(body) >= 2 && strings.HasPrefix(body, `"`) && strings.HasSuffix(body, `"`) {
		body = strings.ReplaceAll(body[1:len(body)-1], `""`, `"`)
	}
	last.Body = body
}

func closesQuote(text string) bool {
	trailing := len(text) - len(strings.TrimRight(text, `"`))
	return trailing%2 == 1
}

func quoteClosesIn(lines []string) bool {
	for _, line := range lines {
		if messagePattern.MatchString(line) {
			return false
		}
		if closesQuote(line) {
			return true
		}
	}
	return false
}

func headerName(line string) string {
	if match := headerPattern.FindStringSubmatch(line); match != nil {
		return strings.TrimSpace(match[1])
	}
	if match := englishHeader.FindStringSubmatch(line); match != nil {
		return strings.TrimSpace(match[1])
	}
	return ""
}

func parseDate(line string) (string, bool) {
	if match := isoDatePattern.FindStringSubmatch(line); match != nil {
		return formatDate(match[1], match[2], match[3])
	}
	if match := englishDatePattern.FindStringSubmatch(line); match != nil {
		return formatDate(match[3], match[1], match[2])
	}
	return "", false
}

func formatDate(year, month, day string) (string, bool) {
	y, _ := strconv.Atoi(year)
	m, _ := strconv.Atoi(month)
	d, _ := strconv.Atoi(day)
	if m < 1 || m > 12 || d < 1 || d > 31 {
		return "", false
	}
	return fmt.Sprintf("%04d-%02d-%02d", y, m, d), true
}

func clockTime(meridiem, hourText, minuteText string) (string, bool) {
	hour, _ := strconv.Atoi(hourText)
	minute, _ := strconv.Atoi(minuteText)
	switch meridiem {
	case "上午", "AM":
		if hour == 12 {
			hour = 0
		}
	case "下午", "PM":
		if hour < 12 {
			hour += 12
		}
	}
	if hour > 23 || minute > 59 {
		return "", false
	}
	return fmt.Sprintf("%02d:%02d", hour, minute), true
}
