package domain

import (
	"encoding/csv"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	MaxBankStatementBytes = 200 << 10
	MaxBankStatementLines = 2000
	maxBankDepositText    = 60
	minGregorianYear      = 1911
)

type BankDeposit struct {
	Line   int    `json:"line"`
	Date   string `json:"date"`
	Amount int64  `json:"amount"`
	Tail   string `json:"tail"`
	Text   string `json:"text"`
	Memo   string `json:"-"`
}

type BankStatement struct {
	Deposits     []BankDeposit `json:"deposits"`
	IgnoredLines int           `json:"ignoredLines"`
}

type statementHeader struct {
	width      int
	deposit    int
	withdrawal int
	balance    int
	amount     int
}

var (
	slashDatePattern   = regexp.MustCompile(`^(\d{2,4})[/.\-](\d{1,2})[/.\-](\d{1,2})`)
	chineseDatePattern = regexp.MustCompile(`^(?:民國)?(\d{2,4})年(\d{1,2})月(\d{1,2})日?`)
	compactDatePattern = regexp.MustCompile(`^(20\d{2})(\d{2})(\d{2})$`)
	groupedMoney       = regexp.MustCompile(`^\d{1,3}(,\d{3})+(\.\d+)?$`)
	decimalMoney       = regexp.MustCompile(`^\d+\.\d+$`)
	plainDigits        = regexp.MustCompile(`^\d+$`)
	accountRun         = regexp.MustCompile(`[0-9*＊Xx\-]{5,}`)
	trailingFiveDigits = regexp.MustCompile(`(\d{5})$`)
)

var (
	depositHeaders    = []string{"存入", "收入", "存款", "轉入金額", "入帳金額", "貸方"}
	withdrawalHeaders = []string{"支出", "提出", "提款", "支取", "借方", "轉出金額"}
	balanceHeaders    = []string{"餘額", "結餘"}
	amountHeaders     = []string{"金額"}
	withdrawalWords   = []string{"提款", "轉出", "扣款", "跨提", "手續費", "繳費", "消費", "支出", "提領"}
	depositWords      = []string{"存入", "轉入", "匯入", "入帳", "存款", "收入"}
)

var fullWidthReplacer = strings.NewReplacer(
	"０", "0", "１", "1", "２", "2", "３", "3", "４", "4",
	"５", "5", "６", "6", "７", "7", "８", "8", "９", "9",
	"，", ",", "／", "/", "．", ".", "－", "-", "＋", "+", "\ufeff", "",
)

func ParseBankStatement(text string) BankStatement {
	statement := BankStatement{Deposits: []BankDeposit{}}
	var header *statementHeader
	for i, raw := range strings.Split(fullWidthReplacer.Replace(text), "\n") {
		if i >= MaxBankStatementLines {
			break
		}
		fields := splitStatementFields(strings.TrimSpace(raw))
		if len(fields) == 0 {
			continue
		}
		date, dateIndex, ok := findStatementDate(fields)
		if !ok {
			if found := parseStatementHeader(fields); found.deposit >= 0 {
				header = &found
			}
			continue
		}
		deposit, ok := parseDepositRow(fields, dateIndex, header)
		if !ok {
			statement.IgnoredLines++
			continue
		}
		deposit.Line = i + 1
		deposit.Date = date
		deposit.Text = depositText(fields)
		deposit.Memo = strings.Join(fields, " ")
		statement.Deposits = append(statement.Deposits, deposit)
	}
	return statement
}

func splitStatementFields(line string) []string {
	if line == "" {
		return nil
	}
	var fields []string
	switch {
	case strings.Contains(line, "\t"):
		fields = strings.Split(line, "\t")
	case hasSeparatorComma(line):
		reader := csv.NewReader(strings.NewReader(line))
		reader.LazyQuotes = true
		reader.FieldsPerRecord = -1
		record, err := reader.Read()
		if err != nil {
			return strings.Fields(line)
		}
		fields = record
	default:
		return strings.Fields(line)
	}
	for i := range fields {
		fields[i] = strings.TrimSpace(fields[i])
	}
	return fields
}

func hasSeparatorComma(line string) bool {
	if strings.Contains(line, `"`) {
		return true
	}
	for i := 0; i < len(line); i++ {
		if line[i] == ',' && !isGroupingComma(line, i) {
			return true
		}
	}
	return false
}

func isGroupingComma(line string, i int) bool {
	if i == 0 || i+3 >= len(line) || !isDigit(line[i-1]) {
		return false
	}
	for j := i + 1; j <= i+3; j++ {
		if !isDigit(line[j]) {
			return false
		}
	}
	return i+4 == len(line) || !isDigit(line[i+4])
}

func isDigit(b byte) bool {
	return b >= '0' && b <= '9'
}

func findStatementDate(fields []string) (string, int, bool) {
	for i, field := range fields {
		if date, ok := ParseStatementDate(field); ok {
			return date, i, true
		}
	}
	return "", -1, false
}

func ParseStatementDate(field string) (string, bool) {
	field = strings.TrimSpace(field)
	for _, pattern := range []*regexp.Regexp{slashDatePattern, chineseDatePattern, compactDatePattern} {
		match := pattern.FindStringSubmatch(field)
		if match == nil {
			continue
		}
		if pattern == compactDatePattern && len(field) != 8 {
			continue
		}
		return calendarDate(match[1], match[2], match[3])
	}
	return "", false
}

func calendarDate(yearText, monthText, dayText string) (string, bool) {
	year, _ := strconv.Atoi(yearText)
	month, _ := strconv.Atoi(monthText)
	day, _ := strconv.Atoi(dayText)
	if year < minGregorianYear {
		year += minGregorianYear
	}
	if year < 2000 || year > 2100 {
		return "", false
	}
	date := time.Date(year, time.Month(month), day, 0, 0, 0, 0, time.UTC)
	if date.Year() != year || int(date.Month()) != month || date.Day() != day {
		return "", false
	}
	return date.Format(time.DateOnly), true
}

func parseStatementHeader(fields []string) statementHeader {
	header := statementHeader{width: len(fields), deposit: -1, withdrawal: -1, balance: -1, amount: -1}
	for i, field := range fields {
		switch {
		case header.deposit < 0 && containsAny(field, depositHeaders):
			header.deposit = i
		case header.withdrawal < 0 && containsAny(field, withdrawalHeaders):
			header.withdrawal = i
		case header.balance < 0 && containsAny(field, balanceHeaders):
			header.balance = i
		case header.amount < 0 && containsAny(field, amountHeaders):
			header.amount = i
		}
	}
	return header
}

func containsAny(text string, words []string) bool {
	for _, word := range words {
		if strings.Contains(text, word) {
			return true
		}
	}
	return false
}

func parseDepositRow(fields []string, dateIndex int, header *statementHeader) (BankDeposit, bool) {
	if header != nil && len(fields) == header.width && header.deposit != dateIndex {
		return depositFromColumns(fields, dateIndex, *header)
	}
	return depositFromTokens(fields, dateIndex)
}

func depositFromColumns(fields []string, dateIndex int, header statementHeader) (BankDeposit, bool) {
	amount, _, ok := parseStatementMoney(fields[header.deposit])
	if !ok || amount <= 0 {
		return BankDeposit{}, false
	}
	tail := ""
	for i, field := range fields {
		if i == dateIndex || i == header.deposit || i == header.withdrawal || i == header.balance {
			continue
		}
		if found := tailIn(field, true); found != "" {
			tail = found
		}
	}
	return BankDeposit{Amount: amount, Tail: tail}, true
}

func depositFromTokens(fields []string, dateIndex int) (BankDeposit, bool) {
	type token struct {
		text      string
		amount    int64
		formatted bool
		money     bool
	}
	tokens := []token{}
	hasFormatted := false
	words := ""
	for i, field := range fields {
		if i == dateIndex || field == "" || field == "-" {
			continue
		}
		if strings.HasPrefix(field, "-") {
			if _, _, isMoney := parseStatementMoney(strings.TrimPrefix(field, "-")); isMoney {
				return BankDeposit{}, false
			}
		}
		amount, formatted, isMoney := parseStatementMoney(field)
		hasFormatted = hasFormatted || (isMoney && formatted)
		tokens = append(tokens, token{text: field, amount: amount, formatted: formatted, money: isMoney})
		if !isMoney {
			words += field
		}
	}
	if containsAny(words, withdrawalWords) && !containsAny(words, depositWords) {
		return BankDeposit{}, false
	}
	var amounts []int64
	tail := ""
	for _, t := range tokens {
		digits := strings.TrimPrefix(t.text, "+")
		switch {
		case t.money && plainDigits.MatchString(digits) && (hasFormatted || len(digits) >= 10 || strings.HasPrefix(digits, "0")):
			if found := tailIn(digits, false); found != "" {
				tail = found
			}
		case t.money:
			amounts = append(amounts, t.amount)
		default:
			if found := tailIn(t.text, true); found != "" {
				tail = found
			}
		}
	}
	if len(amounts) == 0 || amounts[0] <= 0 {
		return BankDeposit{}, false
	}
	return BankDeposit{Amount: amounts[0], Tail: tail}, true
}

func parseStatementMoney(field string) (int64, bool, bool) {
	text := strings.TrimSpace(field)
	text = strings.TrimPrefix(text, "+")
	text = strings.TrimPrefix(text, "NT$")
	text = strings.TrimPrefix(text, "$")
	text = strings.TrimSuffix(text, "元")
	formatted := groupedMoney.MatchString(text)
	if !formatted && !decimalMoney.MatchString(text) && !plainDigits.MatchString(text) {
		return 0, false, false
	}
	whole, fraction, _ := strings.Cut(strings.ReplaceAll(text, ",", ""), ".")
	if strings.Trim(fraction, "0") != "" {
		return 0, false, false
	}
	amount, err := strconv.ParseInt(whole, 10, 64)
	if err != nil {
		return 0, false, false
	}
	return amount, formatted || fraction != "", true
}

func tailIn(field string, scanRuns bool) string {
	if !scanRuns {
		if match := trailingFiveDigits.FindStringSubmatch(field); match != nil {
			return match[1]
		}
		return ""
	}
	tail := ""
	for _, run := range accountRun.FindAllString(field, -1) {
		if match := trailingFiveDigits.FindStringSubmatch(run); match != nil {
			tail = match[1]
		}
	}
	return tail
}

func depositText(fields []string) string {
	nonEmpty := make([]string, 0, len(fields))
	for _, field := range fields {
		if field != "" {
			nonEmpty = append(nonEmpty, field)
		}
	}
	text := strings.Join(nonEmpty, " ")
	if utf8.RuneCountInString(text) <= maxBankDepositText {
		return text
	}
	return string([]rune(text)[:maxBankDepositText]) + "…"
}
