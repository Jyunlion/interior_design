package domain

import (
	"reflect"
	"testing"
)

type parsedWithdrawal struct {
	Date     string
	Amount   int64
	Merchant string
}

func withdrawalsOf(statement WithdrawalStatement) []parsedWithdrawal {
	result := []parsedWithdrawal{}
	for _, w := range statement.Withdrawals {
		result = append(result, parsedWithdrawal{Date: w.Date, Amount: w.Amount, Merchant: w.Merchant})
	}
	return result
}

func TestParseWithdrawalsFindsOutgoingLinesInCommonFormats(t *testing.T) {
	cases := []struct {
		name    string
		text    string
		want    []parsedWithdrawal
		ignored int
	}{
		{
			name: "bank table with withdrawal column skips deposits",
			text: "交易日期\t摘要\t支出\t存入\t餘額\t備註\n" +
				"2026/12/15\t跨行轉入\t\t120,000\t1,350,000\t822*****12345\n" +
				"2026/12/16\t跨行轉出\t35,000\t\t1,315,000\t阿明水電\n" +
				"115/12/17\t提款\t3,000\t\t1,312,000\t\n",
			want: []parsedWithdrawal{
				{Date: "2026-12-16", Amount: 35000, Merchant: "阿明水電"},
				{Date: "2026-12-17", Amount: 3000, Merchant: "提款"},
			},
			ignored: 1,
		},
		{
			name: "CSV with 提出 column and ROC dates",
			text: "日期,摘要,提出,存入,餘額,備註\n" +
				"115/12/03,轉帳,\"12,600\",,\"880,000\",冠軍建材\n" +
				"115/12/04,ATM轉入,,\"60,000\",\"940,000\",\n",
			want:    []parsedWithdrawal{{Date: "2026-12-03", Amount: 12600, Merchant: "冠軍建材"}},
			ignored: 1,
		},
		{
			name: "credit card lines with yearless dates and posting date",
			text: "消費日 入帳日 消費明細 新臺幣金額\n" +
				"12/03 12/05 特力屋 1,200\n" +
				"12/08 12/09 IKEA 宜家家居 3,499\n" +
				"12/10 12/10 本期繳款 -20,000\n" +
				"12/11 12/12 退貨 特力屋 -300\n",
			want: []parsedWithdrawal{
				{Date: "2026-12-03", Amount: 1200, Merchant: "特力屋"},
				{Date: "2026-12-08", Amount: 3499, Merchant: "IKEA 宜家家居"},
			},
			ignored: 2,
		},
		{
			name: "yearless date after today belongs to last year",
			text: "12/25 12/27 全國電子 8,800\n",
			want: []parsedWithdrawal{{Date: "2025-12-25", Amount: 8800, Merchant: "全國電子"}},
		},
		{
			name: "signed amounts without header",
			text: "2026/12/16 跨提 -1,200 1,347,000\n" +
				"2026/12/17　網銀轉出　－５，０００　１，３４２，０００　822****67890\n" +
				"2026/12/18 匯入 +80,000 1,422,000\n" +
				"2026/12/19 轉入 50,000 1,472,000\n" +
				"20261212 14:02:11 全聯福利中心 350\n",
			want: []parsedWithdrawal{
				{Date: "2026-12-16", Amount: 1200, Merchant: "跨提"},
				{Date: "2026-12-17", Amount: 5000, Merchant: "網銀轉出"},
				{Date: "2026-12-12", Amount: 350, Merchant: "全聯福利中心"},
			},
			ignored: 2,
		},
		{
			name: "card statement amount column with currency code",
			text: "交易日期,說明,幣別,金額\n" +
				"2026/12/01,台灣電力公司,TWD,\"2,345\"\n" +
				"2026/12/02,刷卡回饋,TWD,-50\n",
			want:    []parsedWithdrawal{{Date: "2026-12-01", Amount: 2345, Merchant: "台灣電力公司"}},
			ignored: 1,
		},
		{
			name:    "cents that are not whole dollars are ignored",
			text:    "2026/12/15 國外交易 12.34\n",
			want:    []parsedWithdrawal{},
			ignored: 1,
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			statement := ParseWithdrawals(c.text, "2026-12-19")
			if got := withdrawalsOf(statement); !reflect.DeepEqual(got, c.want) {
				t.Fatalf("withdrawals = %+v, want %+v", got, c.want)
			}
			if statement.IgnoredLines != c.ignored {
				t.Fatalf("ignored = %d, want %d", statement.IgnoredLines, c.ignored)
			}
		})
	}
}

func TestParseWithdrawalsKeepsLineNumberAndText(t *testing.T) {
	statement := ParseWithdrawals("\n2026/12/15\t特力屋\t1,200\n", "2026-12-19")
	if len(statement.Withdrawals) != 1 {
		t.Fatalf("withdrawals = %+v", statement.Withdrawals)
	}
	if w := statement.Withdrawals[0]; w.Line != 2 || w.Text != "2026/12/15 特力屋 1,200" {
		t.Fatalf("withdrawal = %+v", w)
	}
}

func TestMatchWithdrawalsRecordsWithinThreeDaysAndSuggestsPayables(t *testing.T) {
	withdrawals := []BankWithdrawal{
		{Date: "2026-12-10", Amount: 1200},
		{Date: "2026-12-10", Amount: 1200},
		{Date: "2026-12-15", Amount: 35000},
		{Date: "2026-12-15", Amount: 8000},
		{Date: "2026-12-15", Amount: 999},
		{Date: "2026-12-01", Amount: 35000},
	}
	candidates := []ExpenseCandidate{
		{Amount: 1200, Paid: true, SpentOn: "2026-12-07", PaidOn: "2026-12-07"},
		{Amount: 1200, Paid: true, SpentOn: "2026-12-11", PaidOn: "2026-12-11"},
		{Amount: 35000, SpentOn: "2026-11-20"},
		{Amount: 35000, SpentOn: "2026-12-01", ExpectedPayOn: "2026-12-14"},
		{Amount: 8000, Paid: true, SpentOn: "2026-12-09", PaidOn: "2026-12-09"},
		{Amount: 35000, SpentOn: "2026-12-18"},
	}
	got := MatchWithdrawals(withdrawals, candidates)
	want := []WithdrawalMatch{
		{Status: ExpenseRecorded, Recorded: &ExpenseOption{Candidate: 1, DayGap: 1}, Possible: []ExpenseOption{}},
		{Status: ExpenseRecorded, Recorded: &ExpenseOption{Candidate: 0, DayGap: 3}, Possible: []ExpenseOption{}},
		{Status: ExpensePossible, Possible: []ExpenseOption{{Candidate: 3, DayGap: 1}, {Candidate: 5, DayGap: 3}, {Candidate: 2, DayGap: 25}}},
		{Status: ExpensePossible, Possible: []ExpenseOption{{Candidate: 4, DayGap: 6}}},
		{Status: ExpenseMissing, Possible: []ExpenseOption{}},
		{Status: ExpensePossible, Possible: []ExpenseOption{{Candidate: 2, DayGap: 11}, {Candidate: 3, DayGap: 13}}},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("matches = %+v\nwant %+v", got, want)
	}
}

func TestMatchWithdrawalsUsesPaidDateOrSpentDate(t *testing.T) {
	withdrawals := []BankWithdrawal{{Date: "2026-12-20", Amount: 50000}}
	candidates := []ExpenseCandidate{{Amount: 50000, Paid: true, SpentOn: "2026-12-01", PaidOn: "2026-12-19"}}
	got := MatchWithdrawals(withdrawals, candidates)
	if got[0].Status != ExpenseRecorded || got[0].Recorded.DayGap != 1 {
		t.Fatalf("matches = %+v", got)
	}
}

func TestMatchWithdrawalsPrefersThePayeeNamedInTheMemo(t *testing.T) {
	const amount = 35000
	line := func(memo string) BankWithdrawal {
		return BankWithdrawal{Date: "2026-12-15", Amount: amount, Memo: memo}
	}
	paid := func(payee, on string) ExpenseCandidate {
		return ExpenseCandidate{Payee: payee, Amount: amount, Paid: true, SpentOn: on, PaidOn: on}
	}
	unpaid := func(payee, on string) ExpenseCandidate {
		return ExpenseCandidate{Payee: payee, Amount: amount, SpentOn: on}
	}
	recorded := func(candidate, gap int) WithdrawalMatch {
		return WithdrawalMatch{Status: ExpenseRecorded, Recorded: &ExpenseOption{Candidate: candidate, DayGap: gap}, Possible: []ExpenseOption{}}
	}
	possible := func(options ...ExpenseOption) WithdrawalMatch {
		return WithdrawalMatch{Status: ExpensePossible, Possible: options}
	}
	tests := []struct {
		name       string
		lines      []BankWithdrawal
		candidates []ExpenseCandidate
		want       []WithdrawalMatch
	}{
		{
			"unpaid expenses list the named payee before a closer date",
			[]BankWithdrawal{line("跨行轉出 阿明水電")},
			[]ExpenseCandidate{unpaid("大華木作", "2026-12-15"), unpaid("阿明水電", "2026-12-01")},
			[]WithdrawalMatch{possible(ExpenseOption{Candidate: 1, DayGap: 14}, ExpenseOption{Candidate: 0, DayGap: 0})},
		},
		{
			"paid expenses match the named payee before a closer date",
			[]BankWithdrawal{line("跨行轉出 阿明水電")},
			[]ExpenseCandidate{paid("大華木作", "2026-12-15"), paid("阿明水電", "2026-12-13")},
			[]WithdrawalMatch{recorded(1, 2)},
		},
		{
			"a named unpaid expense is not hidden by someone else's paid one",
			[]BankWithdrawal{line("跨行轉出 阿明水電")},
			[]ExpenseCandidate{paid("大華木作", "2026-12-15"), unpaid("阿明水電", "2026-12-10")},
			[]WithdrawalMatch{possible(ExpenseOption{Candidate: 1, DayGap: 5}, ExpenseOption{Candidate: 0, DayGap: 0})},
		},
		{
			"a named line is served before an unnamed one with a closer date",
			[]BankWithdrawal{line("跨行轉出"), {Date: "2026-12-17", Amount: amount, Memo: "王*明"}},
			[]ExpenseCandidate{paid("王大明", "2026-12-15"), paid("大華木作", "2026-12-14")},
			[]WithdrawalMatch{recorded(1, 1), recorded(0, 2)},
		},
		{
			"without a name the closest date still wins",
			[]BankWithdrawal{line("跨行轉出")},
			[]ExpenseCandidate{paid("大華木作", "2026-12-13"), paid("阿明水電", "2026-12-15")},
			[]WithdrawalMatch{recorded(1, 0)},
		},
		{
			"a name with another amount changes nothing",
			[]BankWithdrawal{line("跨行轉出 阿明水電")},
			[]ExpenseCandidate{paid("大華木作", "2026-12-15"), {Payee: "阿明水電", Amount: 1, SpentOn: "2026-12-15"}},
			[]WithdrawalMatch{recorded(0, 0)},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := MatchWithdrawals(tt.lines, tt.candidates); !reflect.DeepEqual(got, tt.want) {
				t.Errorf("matches = %+v\nwant %+v", got, tt.want)
			}
		})
	}
}
