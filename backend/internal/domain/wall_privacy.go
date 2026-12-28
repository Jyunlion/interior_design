package domain

import (
	"regexp"
	"strings"
	"unicode/utf8"
)

type WallPrivacy string

const (
	WallPublic WallPrivacy = ""
	WallCode   WallPrivacy = "code"
	WallClient WallPrivacy = "client"
	WallPhone  WallPrivacy = "phone"
	WallMoney  WallPrivacy = "money"
)

type WallClientInfo struct {
	Name  string
	Phone string
}

type WallLine struct {
	Text    string      `json:"text"`
	Private WallPrivacy `json:"private,omitempty"`
}

const clientOnTheWall = "業主"

var (
	entryWords    = regexp.MustCompile(`密碼|密码|口令|暗號|暗号|通關語|門禁|鑰匙|钥匙|磁扣|磁卡|感應卡|感應扣|門卡|遙控器|門鎖|電子鎖|鎖盒|保險箱|信箱|保全設定|解除保全|(?i:pass\s*(?:code|word)|\bpwd?\b|\bpin\b|wi-?fi|\bkey\b)`)
	toldSecret    = regexp.MustCompile(`密碼|密码|口令|暗號|暗号|通關語|鑰匙|钥匙|(?i:pass\s*(?:code|word))|[0-9]{3,}\s*#(?:[^0-9]|$)`)
	keypadCode    = regexp.MustCompile(`[0-9A-Za-z]\s*[#*]|[#*]\s*[0-9]`)
	longNumber    = regexp.MustCompile(`[0-9](?:[ \-_.]?[0-9]){2,}\s*(?i:公分|公厘|公釐|公尺|公斤|cm|mm|kg|v|w)?`)
	measured      = regexp.MustCompile(`(?i:公分|公厘|公釐|公尺|公斤|cm|mm|kg|v|w)$`)
	spokenNumber  = regexp.MustCompile(`[零〇一二三四五六七八九]{3,}`)
	mixedCode     = regexp.MustCompile(`[0-9]+[A-Za-z]+[0-9]+|[A-Za-z]+[0-9]{2,}`)
	landline      = regexp.MustCompile(`\(?0[2-8][0-9]?\)?[ \-]?[0-9]{3,4}[ \-]?[0-9]{3,4}`)
	mobile        = regexp.MustCompile(`09[0-9]{2}[ \-]?[0-9]{3}[ \-]?[0-9]{3}`)
	clockTime     = regexp.MustCompile(`[0-2]?[0-9]:[0-5][0-9]`)
	writtenDate   = regexp.MustCompile(`(?:20[0-9]{2}[/\-.年])?[0-9]{1,2}[/月][0-9]{1,2}日?`)
	money         = regexp.MustCompile(`(?i:nt\$|\$)|[0-9][0-9,]*\s*(?:萬|元|塊)`)
	sentenceBreak = regexp.MustCompile(`[\n\r。；;]+`)
	markedLine    = regexp.MustCompile(`^[\-•・●▪※]+\s*(.+)$`)
	countedLine   = regexp.MustCompile(`^[0-9]{1,2}[.、)）]\s*([^0-9\s].*)$`)
)

const clientTitles = `(?:先生|小姐|太太|女士)`

func WallLines(text string, client WallClientInfo) []WallLine {
	lines := []WallLine{}
	codeFollows := false
	for _, part := range sentenceBreak.Split(text, -1) {
		line := withoutBullet(strings.TrimSpace(part))
		if line == "" {
			continue
		}
		private := privacyOf(line, client)
		if private == WallPublic && codeFollows && strings.ContainsAny(halfWidth(line), "0123456789") {
			private = WallCode
		}
		codeFollows = entryWords.MatchString(halfWidth(line)) && digitsOf(line) == ""
		lines = append(lines, WallLine{Text: line, Private: private})
	}
	return lines
}

func withoutBullet(line string) string {
	for _, bullet := range []*regexp.Regexp{markedLine, countedLine} {
		if found := bullet.FindStringSubmatch(line); found != nil {
			return strings.TrimSpace(found[1])
		}
	}
	return line
}

func privacyOf(line string, client WallClientInfo) WallPrivacy {
	plain := halfWidth(line)
	if entryWords.MatchString(plain) || keypadCode.MatchString(plain) {
		return WallCode
	}
	if client.mentionedIn(plain) {
		return WallClient
	}
	if mobile.MatchString(plain) {
		return WallPhone
	}
	if money.MatchString(plain) {
		return WallMoney
	}
	rest := plain
	for _, harmless := range []*regexp.Regexp{landline, clockTime, writtenDate} {
		rest = harmless.ReplaceAllString(rest, " ")
	}
	for _, number := range longNumber.FindAllString(rest, -1) {
		if !measured.MatchString(number) {
			return WallCode
		}
	}
	if spokenNumber.MatchString(rest) || mixedCode.MatchString(rest) {
		return WallCode
	}
	return WallPublic
}

func (client WallClientInfo) mentionedIn(plain string) bool {
	return client.withoutClient(plain) != plain
}

func (client WallClientInfo) withoutClient(text string) string {
	if digits := digitsOf(client.Phone); len(digits) >= 7 {
		text = phonePattern(digits).ReplaceAllString(text, "")
	}
	name := strings.TrimSpace(client.Name)
	if utf8.RuneCountInString(name) >= 2 {
		text = strings.ReplaceAll(text, name, clientOnTheWall)
	}
	surname, _ := utf8.DecodeRuneInString(name)
	if surname == utf8.RuneError {
		return text
	}
	return regexp.MustCompile(regexp.QuoteMeta(string(surname))+`\p{Han}{0,2}?`+clientTitles).ReplaceAllString(text, clientOnTheWall)
}

func digitsOf(text string) string {
	return strings.Map(func(r rune) rune {
		if r < '0' || r > '9' {
			return -1
		}
		return r
	}, halfWidth(text))
}

func phonePattern(digits string) *regexp.Regexp {
	return regexp.MustCompile(strings.Join(strings.Split(digits, ""), `[ \-]?`))
}

func (client WallClientInfo) ForTheWall(text string) string {
	if toldSecret.MatchString(halfWidth(text)) {
		return ""
	}
	return strings.TrimSpace(mobile.ReplaceAllString(client.withoutClient(text), ""))
}
