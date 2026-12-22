package domain

import (
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const maxWithdrawalMerchant = 40

type BankWithdrawal struct {
	Line     int    `json:"line"`
	Date     string `json:"date"`
	Amount   int64  `json:"amount"`
	Merchant string `json:"merchant"`
	Text     string `json:"text"`
	Memo     string `json:"-"`
}

type WithdrawalStatement struct {
	Withdrawals  []BankWithdrawal `json:"withdrawals"`
	IgnoredLines int              `json:"ignoredLines"`
}

type signedMoney struct {
	value     int64
	plus      bool
	formatted bool
	plain     string
}

var (
	monthDayPattern = regexp.MustCompile(`^(\d{1,2})/(\d{1,2})$`)
	clockPattern    = regexp.MustCompile(`^\d{1,2}:\d{2}(:\d{2})?$`)
	currencyCodes   = map[string]bool{"TWD": true, "NTD": true, "NT$": true, "TW": true, "台幣": true, "新臺幣": true, "新台幣": true}
	creditWords     = []string{"繳款", "退款", "退貨", "退刷", "回饋", "折抵", "溢繳"}
	genericWords    = append([]string{"轉帳", "ATM", "網銀", "網路銀行", "行動銀行", "跨行", "交易"}, withdrawalWords...)
)

func ParseWithdrawals(text, today string) WithdrawalStatement {
	statement := WithdrawalStatement{Withdrawals: []BankWithdrawal{}}
	var header *statementHeader
	for i, raw := range strings.Split(fullWidthReplacer.Replace(text), "\n") {
		if i >= MaxBankStatementLines {
			break
		}
		fields := splitStatementFields(strings.TrimSpace(raw))
		if len(fields) == 0 {
			continue
		}
		date, dates := withdrawalDates(fields, today)
		if date == "" {
			if found := parseStatementHeader(fields); found.withdrawal >= 0 || found.amount >= 0 {
				header = &found
			}
			continue
		}
		withdrawal, ok := parseWithdrawalRow(fields, dates, header)
		if !ok {
			statement.IgnoredLines++
			continue
		}
		withdrawal.Line = i + 1
		withdrawal.Date = date
		withdrawal.Text = depositText(fields)
		withdrawal.Memo = strings.Join(fields, " ")
		statement.Withdrawals = append(statement.Withdrawals, withdrawal)
	}
	return statement
}

func withdrawalDates(fields []string, today string) (string, map[int]bool) {
	first := ""
	dates := map[int]bool{}
	for i, field := range fields {
		date, ok := ParseStatementDate(field)
		if !ok {
			date, ok = monthDayDate(field, today)
		}
		if !ok {
			continue
		}
		dates[i] = true
		if first == "" {
			first = date
		}
	}
	return first, dates
}

func monthDayDate(field, today string) (string, bool) {
	match := monthDayPattern.FindStringSubmatch(strings.TrimSpace(field))
	if match == nil || len(today) < 4 {
		return "", false
	}
	year, err := strconv.Atoi(today[:4])
	if err != nil {
		return "", false
	}
	date, ok := calendarDate(strconv.Itoa(year), match[1], match[2])
	if ok && date > today {
		return calendarDate(strconv.Itoa(year-1), match[1], match[2])
	}
	return date, ok
}

func parseWithdrawalRow(fields []string, dates map[int]bool, header *statementHeader) (BankWithdrawal, bool) {
	if header != nil && len(fields) == header.width {
		skip := map[int]bool{header.deposit: true, header.withdrawal: true, header.balance: true, header.amount: true}
		merchant := withdrawalMerchant(fields, dates, skip)
		if header.withdrawal >= 0 && !dates[header.withdrawal] {
			money, ok := parseSignedMoney(fields[header.withdrawal])
			if !ok || money.value == 0 {
				return BankWithdrawal{}, false
			}
			return BankWithdrawal{Amount: absMoney(money.value), Merchant: merchant}, true
		}
		if header.amount >= 0 && !dates[header.amount] {
			money, ok := parseSignedMoney(fields[header.amount])
			if !ok || money.value == 0 || money.plus || isInflow(rowWords(fields, dates, skip)) {
				return BankWithdrawal{}, false
			}
			return BankWithdrawal{Amount: absMoney(money.value), Merchant: merchant}, true
		}
	}
	return withdrawalFromTokens(fields, dates)
}

func withdrawalFromTokens(fields []string, dates map[int]bool) (BankWithdrawal, bool) {
	var amounts []signedMoney
	hasFormatted := false
	for i, field := range fields {
		if dates[i] {
			continue
		}
		money, ok := parseSignedMoney(field)
		if !ok {
			continue
		}
		hasFormatted = hasFormatted || money.formatted
		amounts = append(amounts, money)
	}
	var first *signedMoney
	for i, money := range amounts {
		if money.plain != "" && (hasFormatted || len(money.plain) >= 10 || strings.HasPrefix(money.plain, "0")) {
			continue
		}
		first = &amounts[i]
		break
	}
	if first == nil || first.value == 0 || first.plus || isInflow(rowWords(fields, dates, nil)) {
		return BankWithdrawal{}, false
	}
	return BankWithdrawal{Amount: absMoney(first.value), Merchant: withdrawalMerchant(fields, dates, nil)}, true
}

func parseSignedMoney(field string) (signedMoney, bool) {
	text := strings.TrimSpace(field)
	negative := strings.HasPrefix(text, "-")
	text = strings.TrimPrefix(text, "-")
	plus := strings.HasPrefix(text, "+")
	amount, formatted, ok := parseStatementMoney(text)
	if !ok || text == "" {
		return signedMoney{}, false
	}
	money := signedMoney{value: amount, plus: plus, formatted: formatted}
	if !negative && !plus && plainDigits.MatchString(text) {
		money.plain = text
	}
	if negative {
		money.value = -amount
	}
	return money, true
}

func absMoney(value int64) int64 {
	if value < 0 {
		return -value
	}
	return value
}

func isInflow(words string) bool {
	return (containsAny(words, depositWords) || containsAny(words, creditWords)) && !containsAny(words, withdrawalWords)
}

func wordFields(fields []string, dates, skip map[int]bool) []string {
	words := []string{}
	for i, field := range fields {
		if dates[i] || skip[i] || field == "" || field == "-" || clockPattern.MatchString(field) || currencyCodes[strings.ToUpper(field)] {
			continue
		}
		if _, isMoney := parseSignedMoney(field); isMoney {
			continue
		}
		if accountRun.FindString(field) == field && strings.ContainsAny(field, "0123456789") {
			continue
		}
		words = append(words, field)
	}
	return words
}

func rowWords(fields []string, dates, skip map[int]bool) string {
	return strings.Join(wordFields(fields, dates, skip), " ")
}

func withdrawalMerchant(fields []string, dates, skip map[int]bool) string {
	words := wordFields(fields, dates, skip)
	specific := []string{}
	for _, word := range words {
		if !containsAny(word, genericWords) {
			specific = append(specific, word)
		}
	}
	if len(specific) > 0 {
		words = specific
	}
	merchant := strings.Join(words, " ")
	if utf8.RuneCountInString(merchant) <= maxWithdrawalMerchant {
		return merchant
	}
	return string([]rune(merchant)[:maxWithdrawalMerchant])
}

func DayGap(a, b string) (int, bool) {
	first, err := time.Parse(time.DateOnly, a)
	if err != nil {
		return 0, false
	}
	second, err := time.Parse(time.DateOnly, b)
	if err != nil {
		return 0, false
	}
	days := int(first.Sub(second).Hours() / 24)
	if days < 0 {
		days = -days
	}
	return days, true
}
