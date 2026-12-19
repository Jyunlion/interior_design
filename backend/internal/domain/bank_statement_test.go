package domain

import (
	"reflect"
	"testing"
)

func TestParseStatementDateAcceptsGregorianAndROCYears(t *testing.T) {
	cases := map[string]string{
		"2026/12/15":          "2026-12-15",
		"2026-12-05":          "2026-12-05",
		"2026.1.5":            "2026-01-05",
		"115/12/15":           "2026-12-15",
		"115/02/03 10:22:11":  "2026-02-03",
		"115年12月15日":          "2026-12-15",
		"民國115年1月2日":          "2026-01-02",
		"20261215":            "2026-12-15",
		"115/02/30":           "",
		"12/15":               "",
		"12,000":              "",
		"1234567":             "",
		"跨行轉入":                "",
		"2026/13/01":          "",
		"99/01/01":            "2010-01-01",
		"2026/12/15 下午 03:00": "2026-12-15",
	}
	for input, want := range cases {
		got, ok := ParseStatementDate(input)
		if want == "" {
			if ok {
				t.Errorf("ParseStatementDate(%q) = %q, want no date", input, got)
			}
			continue
		}
		if !ok || got != want {
			t.Errorf("ParseStatementDate(%q) = %q, %v, want %q", input, got, ok, want)
		}
	}
}

type parsedDeposit struct {
	Date   string
	Amount int64
	Tail   string
}

func depositsOf(statement BankStatement) []parsedDeposit {
	result := []parsedDeposit{}
	for _, d := range statement.Deposits {
		result = append(result, parsedDeposit{Date: d.Date, Amount: d.Amount, Tail: d.Tail})
	}
	return result
}

func TestParseBankStatementFindsDepositsInCommonFormats(t *testing.T) {
	cases := []struct {
		name    string
		text    string
		want    []parsedDeposit
		ignored int
	}{
		{
			name: "tab separated with header and empty withdrawal column",
			text: "交易日期\t摘要\t支出\t存入\t餘額\t備註\n" +
				"2026/12/15\t跨行轉入\t\t120,000\t1,350,000\t822*****12345\n" +
				"2026/12/16\t提款\t5,000\t\t1,345,000\t\n" +
				"2026/12/17\t轉帳\t\t38,500.00\t1,383,500\t王小明 末五碼 54321\n",
			want: []parsedDeposit{
				{Date: "2026-12-15", Amount: 120000, Tail: "12345"},
				{Date: "2026-12-17", Amount: 38500, Tail: "54321"},
			},
			ignored: 1,
		},
		{
			name: "ROC dates in CSV with quoted amounts",
			text: "日期,摘要,提款金額,存款金額,餘額,備註\n" +
				"115/12/15,ATM轉入,,\"60,000\",\"900,000\",0081234567890\n" +
				"115/12/18,手續費,15,,\"899,985\",\n",
			want:    []parsedDeposit{{Date: "2026-12-15", Amount: 60000, Tail: "67890"}},
			ignored: 1,
		},
		{
			name: "whitespace separated copy without header",
			text: "2026/12/15 跨行轉入 120,000 1,350,000 12345\n" +
				"2026/12/16 跨提 -3,000 1,347,000\n" +
				"2026/12/20 ATM轉出 2,000 1,345,000\n" +
				"2026/12/21　匯入　＋８０，０００　１，４２５，０００\n",
			want: []parsedDeposit{
				{Date: "2026-12-15", Amount: 120000, Tail: "12345"},
				{Date: "2026-12-21", Amount: 80000, Tail: ""},
			},
			ignored: 2,
		},
		{
			name: "plain amounts without grouping",
			text: "20261215 轉入 45000 帳號末五碼(00321)\n",
			want: []parsedDeposit{{Date: "2026-12-15", Amount: 45000, Tail: "00321"}},
		},
		{
			name:    "cents that are not whole dollars are ignored",
			text:    "2026/12/15 利息 12.34\n",
			want:    []parsedDeposit{},
			ignored: 1,
		},
		{
			name: "header and blank lines only",
			text: "\n帳號 123-456\n交易明細\n",
			want: []parsedDeposit{},
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			statement := ParseBankStatement(c.text)
			if got := depositsOf(statement); !reflect.DeepEqual(got, c.want) {
				t.Fatalf("deposits = %+v, want %+v", got, c.want)
			}
			if statement.IgnoredLines != c.ignored {
				t.Fatalf("ignored = %d, want %d", statement.IgnoredLines, c.ignored)
			}
		})
	}
}

func TestParseBankStatementKeepsLineNumberAndShortText(t *testing.T) {
	statement := ParseBankStatement("\n2026/12/15\t跨行轉入\t120,000\n")
	if len(statement.Deposits) != 1 {
		t.Fatalf("deposits = %+v", statement.Deposits)
	}
	if d := statement.Deposits[0]; d.Line != 2 || d.Text != "2026/12/15 跨行轉入 120,000" {
		t.Fatalf("deposit = %+v", d)
	}
}

func TestMatchDepositsPrefersTailThenAmountAndNeverReusesACandidate(t *testing.T) {
	deposits := []BankDeposit{
		{Date: "2026-12-15", Amount: 100000, Tail: "11111"},
		{Date: "2026-12-15", Amount: 100000, Tail: "22222"},
		{Date: "2026-12-16", Amount: 100000},
		{Date: "2026-12-16", Amount: 5000},
		{Date: "2026-12-10", Amount: 30000, Tail: "99999"},
	}
	candidates := []DepositCandidate{
		{Amount: 100000, Tails: []string{"33333"}},
		{Amount: 100000, Tails: []string{"22222"}},
		{Amount: 30000},
	}
	recorded := []RecordedDeposit{{Date: "2026-12-10", Amount: 30000, Tail: "99999"}}
	got := MatchDeposits(deposits, candidates, recorded)
	want := []DepositMatch{
		{Confidence: DepositAmountOnly, Candidate: 0, Alternatives: []int{1}},
		{Confidence: DepositAmountTail, Candidate: 1, Alternatives: []int{0}},
		{Confidence: DepositNoMatch, Candidate: -1, Alternatives: []int{0, 1}},
		{Confidence: DepositNoMatch, Candidate: -1, Alternatives: []int{}},
		{Confidence: DepositRecorded, Candidate: -1},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("matches = %+v\nwant %+v", got, want)
	}
}

func TestMatchDepositsTreatsRecordedPaymentAsUsedOnce(t *testing.T) {
	deposits := []BankDeposit{
		{Date: "2026-12-15", Amount: 50000},
		{Date: "2026-12-15", Amount: 50000},
	}
	candidates := []DepositCandidate{{Amount: 50000}}
	recorded := []RecordedDeposit{{Date: "2026-12-15", Amount: 50000, Tail: "12345"}}
	got := MatchDeposits(deposits, candidates, recorded)
	if got[0].Confidence != DepositRecorded || got[1].Confidence != DepositAmountOnly || got[1].Candidate != 0 {
		t.Fatalf("matches = %+v", got)
	}
}

func TestMatchDepositsSuggestsPartialPayments(t *testing.T) {
	none := DepositMatch{Confidence: DepositNoMatch, Candidate: -1, Alternatives: []int{}}
	tests := []struct {
		name       string
		deposits   []BankDeposit
		candidates []DepositCandidate
		want       []DepositMatch
	}{
		{
			name:       "tail known to the case",
			deposits:   []BankDeposit{{Amount: 40000, Tail: "12345"}},
			candidates: []DepositCandidate{{Amount: 100000, Tails: []string{"11111"}, AllowPartial: true}, {Amount: 80000, Tails: []string{"12345"}, AllowPartial: true}},
			want:       []DepositMatch{{Confidence: DepositPartial, Candidate: 1, Alternatives: []int{0}}},
		},
		{
			name:       "single plausible candidate without tail",
			deposits:   []BankDeposit{{Amount: 40000}},
			candidates: []DepositCandidate{{Amount: 100000, AllowPartial: true}, {Amount: 30000, AllowPartial: true}},
			want:       []DepositMatch{{Confidence: DepositPartial, Candidate: 0, Alternatives: []int{}}},
		},
		{
			name:       "ambiguous candidates stay unmatched",
			deposits:   []BankDeposit{{Amount: 40000}},
			candidates: []DepositCandidate{{Amount: 100000, AllowPartial: true}, {Amount: 90000, AllowPartial: true}},
			want:       []DepositMatch{none},
		},
		{
			name:       "tail contradicting the case is not plausible",
			deposits:   []BankDeposit{{Amount: 40000, Tail: "99999"}},
			candidates: []DepositCandidate{{Amount: 100000, Tails: []string{"11111"}, AllowPartial: true}},
			want:       []DepositMatch{none},
		},
		{
			name:       "candidate without a known tail accepts a new tail",
			deposits:   []BankDeposit{{Amount: 40000, Tail: "99999"}},
			candidates: []DepositCandidate{{Amount: 100000, AllowPartial: true}},
			want:       []DepositMatch{{Confidence: DepositPartial, Candidate: 0, Alternatives: []int{}}},
		},
		{
			name:       "deposit above the outstanding amount stays unmatched",
			deposits:   []BankDeposit{{Amount: 120000, Tail: "12345"}},
			candidates: []DepositCandidate{{Amount: 100000, Tails: []string{"12345"}, AllowPartial: true}},
			want:       []DepositMatch{none},
		},
		{
			name:       "candidates that do not allow partial are skipped",
			deposits:   []BankDeposit{{Amount: 40000, Tail: "12345"}},
			candidates: []DepositCandidate{{Amount: 100000, Tails: []string{"12345"}}},
			want:       []DepositMatch{none},
		},
		{
			name:       "full match wins and a candidate is used once",
			deposits:   []BankDeposit{{Amount: 40000}, {Amount: 40000}, {Amount: 100000}},
			candidates: []DepositCandidate{{Amount: 100000, AllowPartial: true}},
			want:       []DepositMatch{none, none, {Confidence: DepositAmountOnly, Candidate: 0, Alternatives: []int{}}},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := MatchDeposits(tt.deposits, tt.candidates, nil)
			if !reflect.DeepEqual(got, tt.want) {
				t.Fatalf("matches = %+v\nwant %+v", got, tt.want)
			}
		})
	}
}
